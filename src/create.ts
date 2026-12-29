import fs from "fs-extra";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import chalk from "chalk";
import * as p from "./interaction";
import ora from "ora";
import { downloadTemplate } from "./download";
import { freshnessLabel, parseTemplateRef } from "./template-ref";
import { getAllTemplates } from "./templates";
import {
  validateProjectName, copyTemplate, installDependencies,
  detectPackageManager, getPackageManagerVersion, getGitUser,
} from "./utils";
import type {
  SelectedTemplate, TemplateConfig, ProjectConfig, CreateOptions,
  DownloadedTemplate, PackageManager,
} from "./types";
import {
  isTrimmableTemplate, selectTrimMode, getPresetSelection,
  executeTrimming, getTrimSummary, keepSelection, type TrimSelection,
} from "./trimmer";
import {
  assertTemplateRuntime, getRequiredPackageManager, isVersionSupported,
  resolveDownloadedTemplateRuntime, runTemplateInitializer,
} from "./template-runtime";
import { getProjectGuidance, writeProjectGuide } from "./project-guide";
import { CreationCancelled } from "./interaction";
import { version } from "../package.json";
import { applyBrand } from "./brand";
import { platformOf, readCapabilities } from "./capabilities";

function answer<T>(value: T | symbol): T {
  if (p.isCancel(value)) throw new CreationCancelled();
  return value as T;
}

function step(number: number, title: string): void {
  p.log.step(`${chalk.magentaBright(`${number}/3`)}  ${chalk.bold(title)}`);
}

/** A single creation path for both the wizard and automation. */
export async function createProject(
  projectName: string | undefined,
  options: CreateOptions = {},
): Promise<boolean> {
  if (options.ref !== undefined) parseTemplateRef(options.ref);
  if (options.from && options.template) {
    throw new Error("--from 与 --template 只能选择一个。内置模板用 -t，自定义仓库用 --from。");
  }
  if (!options.yes && (!process.stdin.isTTY || !process.stdout.isTTY)) {
    throw new Error("当前终端无法交互。请加 --yes 使用默认设置，例如：robot create my-app -t robot-admin --yes --skip-install");
  }
  if (options.yes && !projectName?.trim()) {
    throw new Error("使用 --yes 时请提供项目目录，例如：robot create my-app --yes。");
  }
  if (options.keep !== undefined && options.preset && options.preset !== "custom") {
    throw new Error("--keep 已指定自定义保留项，请移除 --preset lite 或 full。");
  }
  if (options.yes && options.preset === "custom" && options.keep === undefined) {
    throw new Error("自定义预设需要交互选择功能。请用 --keep 指定保留项，或移除 --yes。");
  }
  p.intro(options.dryRun ? "创建预览" : "创建项目", version);
  try {
    if (!options.yes) step(1, "项目与用途");
    const template = options.from ? customTemplate(options.from)
      : await selectTemplate(options.keep !== undefined && !options.template ? { ...options, template: "robot-admin" } : options);
    assertTemplateRuntime(template);
    if ((options.h5Deploy || options.standards === false) && template.key !== "robot-h5")
      throw new Error("--h5-deploy 和 --no-standards 仅用于 robot-h5，请指定 -t robot-h5 或移除这些选项。");
    if (options.keep !== undefined && !isTrimmableTemplate(template))
      throw new Error("--keep 仅适用于 robot-admin 主分支。移动端与其他模板不使用 PC 功能。");
    const name = await handleProjectName(projectName, template, options);
    let selection: TrimSelection | undefined;
    if (options.keep !== undefined) selection = keepSelection(options.keep);
    else if (isTrimmableTemplate(template)) {
      selection = options.preset && options.preset !== "custom"
        ? getPresetSelection(options.preset)
        : options.yes ? getPresetSelection("lite") : await selectTrimMode(options.preset);
    } else if (options.preset && options.preset !== "full") {
      throw new Error(`${template.name} 暂不支持 ${options.preset} 预设，请移除 --preset。`);
    }
    if (!options.yes) step(2, "产品与初始化");
    const config = await configureProject(name, options, template);
    if (!options.yes) step(3, options.dryRun ? "核对设置" : "确认创建");
    showCreationPlan(name, template, config, options, selection);
    if (options.dryRun) {
      const exists = await fs.pathExists(path.resolve(name));
      if (exists) p.log.warn(options.yes
        ? "目标目录已存在。--yes 不会覆盖，请改用新目录。"
        : "目标目录已存在。实际创建时需确认是否替换，也可以换一个目录。");
      p.outro("预览完成，未下载模板或写入项目。" + (exists ? "" : "移除 --dry-run 后即可创建。"));
      return false;
    }
    if (!options.yes && !answer(await p.confirm({ message: "按以上设置创建项目？", initialValue: true }))) {
      throw new CreationCancelled();
    }
    return await executeCreation(name, template, config, options, selection);
  } catch (error) {
    if (error instanceof CreationCancelled) {
      p.outro("已取消创建。");
      return false;
    }
    throw error;
  }
}

function customTemplate(source: string): SelectedTemplate {
  const repoUrl = source.trim();
  // Only accept credential-free clone addresses. The URL becomes public project metadata.
  let valid = /^git@[\w.-]+:[\w./-]+$/.test(repoUrl);
  if (/^(https?|ssh):\/\//.test(repoUrl)) {
    try {
      const url = new URL(repoUrl);
      valid = !url.password && (!url.username || (url.protocol === "ssh:" && url.username === "git"))
        && url.pathname.length > 1 && !/[?#\\]/.test(repoUrl);
    } catch { valid = false; }
  }
  if (!valid || /\s|\p{Cc}/u.test(repoUrl)) {
    throw new Error("请使用不含凭据、查询参数或片段的 Git 仓库地址，例如 https://github.com/org/repo 或 git@github.com:org/repo.git。");
  }
  return {
    key: "custom", name: "自定义 Git 模板", description: "按仓库自身的文档与运行约定初始化",
    repoUrl, features: [], version: "full",
  };
}

async function selectTemplate(options: CreateOptions): Promise<SelectedTemplate> {
  const all = getAllTemplates();
  if (options.template) {
    const template = Object.hasOwn(all, options.template) ? all[options.template] : undefined;
    if (!template) throw new Error(`模板「${options.template}」不存在。运行 robot list 查看可用模板，或用 --from 指定仓库。`);
    if (template.status === "coming-soon") throw new Error(`模板「${options.template}」尚未上线。运行 robot list 查看当前可用模板。`);
    return { key: options.template, ...template };
  }
  if (options.yes) return { key: "robot-admin", ...all["robot-admin"] };
  const available = Object.entries(all).filter(([, template]) => template.status !== "coming-soon");
  if (options.advanced) return selectAdvancedTemplate(available);
  const selected = answer(await p.select({
    message: "你要创建哪类项目？", summary: "项目类型",
    options: [
      { value: "robot-admin", label: "PC 管理后台", hint: "Vue · Naive UI · 登录、权限与业务组件" },
      { value: "robot-h5", label: "移动 H5 / 企业 WebView", hint: "Beta · Vant · 含 wl-mbase 集成配置" },
      { value: "advanced", label: "更多架构", hint: "Monorepo、微前端、模块联邦" },
    ], initialValue: "robot-admin",
  }));
  if (selected === "advanced") return selectAdvancedTemplate(available.filter(([, t]) => t.advanced));
  return { key: selected, ...all[selected] };
}

async function selectAdvancedTemplate(available: [string, TemplateConfig][]): Promise<SelectedTemplate> {
  const selected = answer(await p.select({
    message: "选择项目架构", summary: "项目架构",
    options: available.map(([key, template]) => ({
      value: key, label: template.name.replace(/\s*完整版$/, ""),
      hint: `${template.status === "beta" ? "Beta · " : ""}${template.description}`,
    })),
  }));
  return { key: selected, ...available.find(([key]) => key === selected)![1] };
}

async function handleProjectName(name: string | undefined, template: SelectedTemplate, options: CreateOptions): Promise<string> {
  const defaultName = template.key === "robot-h5" ? "my-mobile-app" : "my-admin-app";
  const candidate = name?.trim();
  if (candidate) {
    const result = validateProjectName(candidate);
    if (result.valid) return candidate;
    if (options.yes) throw new Error(`项目目录无效：${result.errors.join("；")}`);
    p.log.warn(result.errors.join("；"));
  }
  return answer(await p.text({
    message: "项目目录",
    placeholder: defaultName,
    defaultValue: defaultName,
    validate: (input) => validateProjectName(input?.trim() || defaultName).errors[0],
  })).trim() || defaultName;
}

async function configureProject(name: string, options: CreateOptions, template: SelectedTemplate): Promise<ProjectConfig> {
  const platform = platformOf(template);
  const defaultTitle = platform === "pc" ? "Robot Admin" : platform === "h5" ? "Robot H5" : name;
  const title = options.title?.trim() || (options.yes ? defaultTitle : answer(await p.text({
    message: "产品名称（写入项目配置）", summary: "产品名称", defaultValue: defaultTitle,
  })).trim() || defaultTitle);
  if (Array.from(title).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
    throw new Error("产品名称请使用单行文字，不要包含换行或控制字符。");
  }
  const required = getRequiredPackageManager(template);
  if (required && options.packageManager && options.packageManager !== required) {
    throw new Error(`${template.name} 使用 ${required}，不能选择 ${options.packageManager}。请移除 --package-manager 或指定 ${required}。`);
  }
  const fixedManager = required || options.packageManager;
  const available = fixedManager ? [fixedManager] : detectPackageManager();
  let packageManager: PackageManager = required || options.packageManager || available[0] || "npm";
  let initGit = options.git !== false;
  let installDeps = !options.skipInstall;
  let description = options.description?.trim() || "";
  let author = options.author?.trim() ?? getGitUser();
  const canCustomize = installDeps || initGit || (!fixedManager && available.length > 1)
    || options.description === undefined || options.author === undefined;
  if (!options.yes && canCustomize) {
    p.log.info(required
      ? `模板使用 ${required}${template.runtime?.packageManagerVersion ? ` ${template.runtime.packageManagerVersion}` : ""}，已自动匹配。`
      : `默认使用 ${packageManager} 安装依赖。`);
    const mode = answer(await p.select({
      message: "如何完成初始化？", summary: "初始化",
      options: [
        { value: "quick", label: "使用默认设置", hint: `${installDeps ? `${packageManager} 安装依赖` : "跳过安装"} · ${initGit ? "Git main 分支" : "不初始化 Git"}` },
        ...(!options.skipInstall ? [{ value: "files", label: "先生成项目文件", hint: "跳过依赖安装，稍后按指引启动" }] : []),
        { value: "custom", label: "调整初始化设置", hint: "调整未指定的选项，命令行参数保持不变" },
      ], initialValue: "quick",
    }));
    if (mode === "files") installDeps = false;
    if (mode === "custom") {
      if (!options.skipInstall) installDeps = answer(await p.confirm({ message: "现在安装依赖？", initialValue: true }));
      if (!fixedManager && available.length > 1) packageManager = answer(await p.select({
        message: "包管理器", options: available.map((manager) => ({ value: manager, label: manager })), initialValue: packageManager,
      }));
      if (options.git !== false) initGit = answer(await p.confirm({ message: "初始化 Git main 分支并创建首次提交？", initialValue: true }));
      description = options.description ?? answer(await p.text({ message: "项目描述（可选）", placeholder: "回车跳过", defaultValue: description }));
      author = options.author ?? answer(await p.text({ message: "作者（可选）", placeholder: "回车使用 Git 用户名", defaultValue: author }));
    }
  }
  const config: ProjectConfig = { title, initGit, installDeps, packageManager, description, author };
  if (template.key === "robot-h5") {
    config.h5Deploy = options.h5Deploy;
    if (options.standards === false) config.standards = false;
  }
  // A new manifest may require a different version. Only the downloaded
  // template can decide whether to skip a requested installation.
  if (options.dryRun) checkInstallAvailability(template, config);
  return config;
}

/** Missing tools leave usable files and an explicit next step. */
function checkInstallAvailability(template: SelectedTemplate, config: ProjectConfig): void {
  const required = getRequiredPackageManager(template);
  if (required && required !== config.packageManager) {
    p.log.info(`已按下载后的模板要求改用 ${required}。`);
    config.packageManager = required;
  }
  if (!config.installDeps) return;
  const version = getPackageManagerVersion(config.packageManager);
  const range = required ? template.runtime?.packageManagerVersion : undefined;
  if (!version || !isVersionSupported(version, range)) {
    const advice = template.key === "custom" ? "请先安装符合要求的包管理器。" : `运行 robot doctor -t ${template.key} 查看安装建议。`;
    p.log.warn(`${config.packageManager}${version ? ` ${version}` : " 未安装"}${range ? `，模板要求 ${range}` : ""}。将跳过依赖安装。${advice}`);
    config.installDeps = false;
  }
}

function showCreationPlan(name: string, template: SelectedTemplate, config: ProjectConfig, options: CreateOptions, selection?: TrimSelection): void {
  const lines = [
    `产品名称  ${config.title}`,
    template.key === "robot-admin" || template.key === "robot-h5"
      ? `品牌展示  ${options.brand === false ? "保留模板原样" : "兼容时同步至登录页和加载页"}` : "",
    `项目目录  ${path.resolve(name)}`,
    config.h5Deploy ? `默认部署  ${config.h5Deploy === "standalone" ? "独立应用" : "宿主集成"} · 本地开发保持演示模式` : "",
    config.standards === false ? "提交工具  不启用模板 Git 工具，保留代码检查" : "",
    `项目模板  ${template.name.replace(/\s*完整版$/, "")}${template.status === "beta" ? " · Beta" : ""}`,
    selection ? `用途预设  ${getTrimSummary(selection)}` : "",
    `运行要求  Node ${template.runtime?.node || "以下载后的 package.json 为准"}`,
    `包管理器  ${config.packageManager}${template.runtime?.packageManagerVersion ? ` ${template.runtime.packageManagerVersion}` : ""}`,
    `初始化    ${config.initGit ? "Git main 分支" : "不初始化 Git"} · ${config.installDeps ? "安装依赖" : "跳过依赖安装"}`,
    `模板来源  ${template.repoUrl}${!options.ref && template.branch ? ` #${template.branch}` : ""}`,
    options.ref ? `固定版本  ${options.ref} · 仅接受指定版本` : "",
    !options.ref && template.giteeUrl ? "备用来源  Gitee 镜像，可能落后于主仓库" : "",
    `缓存策略  ${options.noCache ? "重新下载，不读写缓存" : options.ref ? "按完整提交号匹配" : "先核对远端提交，有更新再下载"}`,
  ].filter(Boolean);
  p.note(lines.join("\n"), options.dryRun ? "创建计划 · 预览" : "创建计划");
  const guidance = getProjectGuidance(template, config);
  if (guidance.length) p.note(guidance.join("\n"), "开始前了解");
  if (options.dryRun) p.log.info("实际创建时会按下载的模板重新核对运行环境。");
}

async function executeCreation(name: string, selectedTemplate: SelectedTemplate, config: ProjectConfig, options: CreateOptions, selection?: TrimSelection): Promise<boolean> {
  const projectPath = path.resolve(name);
  const spinner = ora({ text: "准备项目…", color: "cyan", isSilent: !process.stdout.isTTY }).start();
  const controller = new AbortController();
  const onInterrupt = () => controller.abort(new Error("已取消创建"));
  const checkCancelled = () => { if (controller.signal.aborted) throw new CreationCancelled(); };
  process.once("SIGINT", onInterrupt);
  let downloaded: DownloadedTemplate | undefined;
  let backupPath: string | undefined;
  let projectCreated = false;
  let generationComplete = false;
  let template = selectedTemplate;
  try {
    if (await fs.pathExists(projectPath)) {
      spinner.stop();
      if (options.yes) throw new Error(`目录已存在：${projectPath}。--yes 不会覆盖已有文件，请使用新目录或交互式创建。`);
      p.log.warn(`目录已存在：${projectPath}`);
      const overwrite = answer(await p.confirm({ message: "备份现有目录后，用新项目替换？创建失败将自动恢复。", initialValue: false }));
      if (!overwrite) throw new CreationCancelled();
      backupPath = path.join(path.dirname(projectPath), `.${name.slice(0, 80)}.robot-backup-${randomUUID()}`);
      spinner.start("先下载并校验模板，现有目录暂不改动…");
    }
    downloaded = await downloadTemplate(template, { spinner, noCache: options.noCache, signal: controller.signal, ref: options.ref });
    template = await resolveDownloadedTemplateRuntime(downloaded.path, template);
    checkInstallAvailability(template, config);
    checkCancelled();
    if (backupPath) await fs.move(projectPath, backupPath);
    // Claim an empty directory atomically; a concurrently created path is never ours to delete.
    await fs.mkdir(projectPath);
    projectCreated = true;
    spinner.text = "复制项目与团队配置…";
    await copyTemplate(downloaded.path, projectPath, spinner);
    checkCancelled();
    if (selection && selection.mode !== "full") await executeTrimming(projectPath, selection, spinner);
    checkCancelled();
    spinner.text = "写入产品名称与项目配置…";
    await processProjectConfig(projectPath, name, template, config);
    checkCancelled();
    if (template.initializer) await runTemplateInitializer(projectPath, name, template, config, spinner, controller.signal);
    checkCancelled();
    const caps = await readCapabilities(projectPath, template, (await fs.readJson(path.join(projectPath, "package.json"))).scripts);
    const branding = await applyBrand(projectPath, caps, config.title || name, options.brand);
    const guide = await writeProjectGuide(projectPath, name, template, config, downloaded, selection, { caps, branding });
    checkCancelled();
    let gitInitialized = false;
    if (config.initGit) {
      spinner.text = "初始化 Git main 分支…";
      gitInitialized = initializeGitRepository(projectPath);
    }
    checkCancelled();
    generationComplete = true;
    // Dependency installation is recoverable: preserve a fully generated project.
    let installed: boolean | null = null;
    if (config.installDeps) {
      spinner.stop();
      p.log.step(`安装依赖 · ${config.packageManager} install`);
      installed = await installDependencies(projectPath, undefined, config.packageManager, controller.signal);
      spinner.start("整理启动指引…");
    }
    spinner.stop();
    if (backupPath) p.log.warn(`原目录备份位于 ${backupPath}。确认新项目正常后可手动清理。`);
    if (downloaded.freshness === "offline")
      p.log.warn(`未能核对远端版本，正在使用 ${downloaded.cachedAt} 的缓存。需要最新模板时请联网加 --no-cache 重试。`);
    if (downloaded.freshness === "unverified")
      p.log.warn("当前来源无法核实主仓库提交。需要精确复现时，请用 --ref 指定完整提交号。");
    const failed = installed === false;
    if (caps.warning) p.log.warn(caps.warning);
    if (branding === "unavailable") p.log.warn("当前模板的品牌结构无法安全识别，已保留原有展示。请查看 ROBOT_PROJECT.md。");
    if (failed) {
      p.log.warn("项目文件已生成，依赖安装需要重试。");
      process.exitCode = 1;
    } else {
      console.log("\n  " + chalk.greenBright.bold("✓ 项目已生成") + "  " + chalk.bold(name));
    }
    if (config.initGit && !gitInitialized) p.log.warn("首次提交未完成，请检查 Git 身份与仓库状态。");
    p.note([
      `来源  ${downloaded.source || template.repoUrl}${downloaded.fromCache ? " · 缓存" : ""}`,
      ...(downloaded.freshness ? [`版本  ${freshnessLabel[downloaded.freshness]}${downloaded.ref ? " · " + downloaded.ref : ""}`] : []),
      `提交  ${downloaded.revision?.slice(0, 12) || "未提供（归档下载或旧缓存）"}`,
      `Git   ${gitInitialized ? "main 分支，已创建首次提交" : config.initGit ? "首次提交未完成" : "已跳过"}`,
      `依赖  ${installed === true ? "安装完成" : failed ? "安装失败，项目文件已保留" : "未安装"}`,
    ].join("\n"), "创建记录");
    p.startup(guide, name, installed === true);
    const launcher = process.env.npm_command === "exec" ? "npx @agile-team/robot-cli@latest" : "robot";
    p.outro(`项目内运行 ${launcher} info --start 可回看指引，详细配置见 ROBOT_PROJECT.md。`);
    return installed !== false;
  } catch (error) {
    if (projectCreated && !generationComplete) await fs.remove(projectPath).catch(() => {});
    if (backupPath && generationComplete) {
      p.log.warn(`项目文件已保留在 ${projectPath}，原目录备份位于 ${backupPath}。`);
    } else if (backupPath && await fs.pathExists(backupPath)) {
      try {
        await fs.move(backupPath, projectPath);
        p.log.warn("创建未完成，原目录已恢复。");
      } catch (restoreError) {
        throw new Error(`${(error as Error).message}\n原目录恢复失败，备份保留在：${backupPath}\n${(restoreError as Error).message}`);
      }
    }
    if (spinner.isSpinning) spinner.stop();
    if (controller.signal.aborted) throw new CreationCancelled();
    throw error;
  } finally {
    process.removeListener("SIGINT", onInterrupt);
    if (downloaded?.cleanupPath) await fs.remove(downloaded.cleanupPath).catch(() => {});
  }
}

export async function processProjectConfig(projectPath: string, name: string, template: SelectedTemplate, config: ProjectConfig): Promise<void> {
  const pkgPath = path.join(projectPath, "package.json");
  const pkg = await fs.readJson(pkgPath);
  pkg.name = name;
  pkg.description = config.description || `基于 ${template.name.replace(/\s*完整版$/, "")} 创建的项目`;
  if (config.author) pkg.author = config.author;
  else delete pkg.author;
  delete pkg.repository;
  delete pkg.bugs;
  delete pkg.homepage;
  await fs.writeJson(pkgPath, pkg, { spaces: 2 });
  for (const [from, to] of [["_gitignore", ".gitignore"], ["_env.example", ".env.example"]]) {
    const source = path.join(projectPath, from);
    if (await fs.pathExists(source)) await fs.move(source, path.join(projectPath, to), { overwrite: false });
  }
  if (template.key === "robot-admin" && config.title) {
    const envPath = path.join(projectPath, "envs/.env");
    if (await fs.pathExists(envPath)) {
      const env = await fs.readFile(envPath, "utf8");
      // Vite's dotenv parser does not preserve embedded double quotes. The
      // brand JSON retains the exact original display text, including HTML.
      const title = /["\\]/.test(config.title) && !config.title.includes("'")
        ? "'" + config.title.replace(/\$/g, "\\$") + "'"
        : JSON.stringify(config.title).replace(/\$/g, "\\$");
      await fs.writeFile(envPath, env.replace(/^VITE_APP_TITLE\s*=.*$/m, () => `VITE_APP_TITLE=${title}`));
    }
  }
}

function initializeGitRepository(projectPath: string): boolean {
  try {
    execFileSync("git", ["init", "-b", "main"], { cwd: projectPath, stdio: "ignore", timeout: 10_000 });
    execFileSync("git", ["add", "."], { cwd: projectPath, stdio: "ignore", timeout: 30_000 });
    execFileSync("git", ["commit", "-m", "feat: 初始化项目"], { cwd: projectPath, stdio: "ignore", timeout: 30_000 });
    return true;
  } catch {
    return false;
  }
}
