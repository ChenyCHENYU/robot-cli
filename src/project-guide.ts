import fs from "fs-extra";
import path from "node:path";
import type { DownloadedTemplate, ProjectConfig, SelectedTemplate } from "./types";
import { getTrimSummary, keptGroups, type TrimSelection } from "./trimmer";
import { readCapabilities, type Capabilities } from "./capabilities";
import { brandFile, type Branding } from "./brand";
import { getAllTemplates } from "./templates";
import { TOGGLES } from "./trim-options";
import { commitId, freshnessLabel } from "./template-ref";

type Hint = { label: string; value: string };
export interface ProjectGuide {
  name: string;
  template: string;
  manager: string;
  install: string;
  start?: string;
  checks: string[];
  before: Hint[];
  verify: string;
  more: Hint[];
}

type ProjectPackage = {
  name?: string;
  scripts?: Record<string, unknown>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  packageManager?: string;
  version?: string;
  engines?: { node?: string };
};

const metadataFile = ".robot-cli/project.json";

/** Read only regular JSON files in this project. Never evaluate the project's code. */
export async function projectJson(root: string, relative: string) {
  const file = path.join(root, relative);
  try {
    if ((await fs.realpath(file)) === file && (await fs.stat(file)).isFile()) {
      const value = await fs.readJson(file);
      if (value && typeof value === "object" && !Array.isArray(value)) return value;
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(relative === metadataFile
        ? `找不到 ${metadataFile}，请进入 Robot CLI 创建的项目，或指定项目目录。`
        : `项目缺少 ${relative}，请确认目录和文件是否完整。`);
    }
  }
  throw new Error(`无法读取 ${relative}，请检查它是否为项目内有效的 JSON 文件。`);
}

function hasScript(pkg: ProjectPackage, key: string): boolean {
  const command = pkg.scripts?.[key];
  return typeof command === "string" && Boolean(command.trim());
}

/** Suggest only a script that is present in the generated package. */
export async function getProjectStartCommand(root: string, template: SelectedTemplate, manager: ProjectConfig["packageManager"]): Promise<string | undefined> {
  const pkg = await projectJson(await fs.realpath(root), "package.json");
  const { start } = await readCapabilities(root, template, pkg.scripts);
  return start ? `${manager} run ${start}` : undefined;
}

/** Guidance describes the delivered template, including integration still needed. */
export function getProjectGuidance(template: SelectedTemplate, config: ProjectConfig): string[] {
  const notes: string[] = [];
  if (template.key === "robot-admin") {
    notes.push("使用 Mock 体验登录，接入业务前检查接口、认证和菜单权限。");
  } else if (template.key === "robot-h5") {
    notes.push("H5 Beta · 本地演示与 wl-mbase 宿主接入的身份来源不同，请按生成项目的运行配置验证。");
    if (!config.initGit) notes.push("已跳过 Git。按分支构建前请核对发布分支和部署环境。");
  } else if (template.advanced) {
    notes.push(template.key === "robot-monorepo"
      ? "请先核对工作区中的应用目录、依赖关系和启动顺序。"
      : "请先在模板 README 核对主子应用入口、端口和部署约定。");
  } else if (template.key === "custom") {
    notes.push("自定义仓库只执行通用项目初始化，启动脚本和业务接入方式请以原仓库 README 为准。");
  }
  return notes;
}

/** Shared by the generated Markdown and the live `robot info --start` view. */
async function buildGuide(
  root: string,
  pkg: ProjectPackage,
  name: string,
  template: Pick<SelectedTemplate, "key" | "name" | "startScript" | "advanced">,
  manager: string,
  caps: Capabilities,
  branding?: Branding,
): Promise<ProjectGuide> {
  const key = template.key;
  const has = (file: string) => fs.existsSync(path.join(root, file));
  const start = caps.start ? `${manager} run ${caps.start}` : undefined;
  const checks = caps.checks.map(script => `${manager} run ${script}`);
  const before: Hint[] = [];
  const more: Hint[] = [];
  let verify = "打开开发服务给出的地址，核对首页和主要操作。";
  const preserved = caps.brandMode === "native-v1" && branding === "disabled";
  const branded = (branding === "configured" || preserved) && has(brandFile);
  if (branded) {
    before.push({ label: "品牌配置", value: (preserved ? "已保留模板设置 · " : "") + brandFile + " · 标题、副标题、Logo 与版权" });
    more.push({ label: "更换标识", value: "图片放到 public/，logo 填相对文件名，如 brand/logo.svg。留空沿用模板，修改后重启。" });
  } else if (branding === "configured") {
    before.push({ label: "品牌配置", value: brandFile + " 已缺失，请从版本记录恢复。" });
  }
  if (branding === "unavailable") {
    more.push({ label: "品牌配置", value: "未识别品牌入口，已保留模板原有展示。请检查模板版本和品牌文件。" });
  }
  if (caps.warning) more.push({ label: "模板声明", value: caps.warning });
  if (key === "robot-admin") {
    if (!branded && has("envs/.env")) before.push({ label: "应用标题", value: "envs/.env → VITE_APP_TITLE" });
    if (!branded && has("src/views/login/index.vue")) {
      more.push({ label: "登录页品牌", value: "在 src/views/login/index.vue 核对登录面板标题，它可能与项目标题分别配置。" });
    }
    if (!branded && has("src/router/permission.ts")) {
      more.push({ label: "标签页标题", value: "在 src/router/permission.ts 核对路由默认标题 DEFAULT_TITLE。" });
    }
    if (has("envs")) {
      before.push({ label: "登录与数据", value: "在 envs/ 核对认证与数据模式。Mock 演示请勿使用真实密码。" });
      more.push({ label: "开发联调", value: "可新建或修改 envs/.env.development.local，覆盖 VITE_AUTH_MODE、VITE_DATA_MODE 和 VITE_API_BASE 后重启。" });
      more.push({ label: "登录后无菜单", value: "确认当前公司、账号角色和菜单授权，再检查权限接口的响应。" });
    }
    if (hasScript(pkg, "build:application")) {
      more.push({ label: "业务构建", value: `核对 VITE_DEPLOYMENT_PROFILE 后执行 ${manager} run build:application。` });
    }
    verify = "用测试账号登录，核对首页、菜单权限和刷新后的登录状态。";
  } else if (key === "robot-h5") {
    const profiles = "build/app-profiles.json";
    const environments = "build/environments.json";
    const loginTitle = "src/views/login/components/LoginTitle/index.vue";
    if (!branded && has(loginTitle)) more.push({ label: "登录页品牌", value: `在 ${loginTitle} 核对标识、标题和副标题。` });
    if (has(profiles)) {
      const config = await projectJson(root, profiles);
      if (config.defaultDeployment === "standalone")
        more.push({ label: "默认部署", value: "独立应用 · 核对登录服务、权限接口与部署路径。" });
      if (config.defaultDeployment === "integrated")
        more.push({ label: "默认部署", value: "宿主集成 · 核对 wl-mbase 地址与宿主授权。" });
      // The H5 template defaults to demo in development, even when deployment is integrated.
      const mode = config.defaultDevelopment ?? (config.profiles?.demo ? "demo" : undefined);
      if (mode === "integrated") {
        before.push({ label: "宿主接入", value: "从可信门户进入，确认 wl-mbase 授权与身份传递。" });
        verify = "在宿主中打开应用，确认免登、首页和返回操作。";
      } else if (mode === "demo") {
        before.push({ label: "本地演示", value: "默认使用 Mock，联调前切换真实接口和登录方式。" });
        verify = "在浏览器完成 Mock 登录，检查首页与移动端导航。";
      } else if (mode === "standalone") {
        before.push({ label: "独立运行", value: "确认账号服务和权限接口可访问。" });
        verify = "用测试账号登录，检查首页和移动端导航。";
      }
      more.push({ label: "首页与导航", value: `${profiles} → 核对开发预设、部署预设和首页。` });
    }
    if (has(environments)) {
      before.push({ label: "接口与路径", value: `${environments} → 检查 API、代理与部署路径。` });
      more.push({ label: "刷新时 404", value: "核对部署路径，并检查服务器是否将前端路由回退到应用的 index.html。" });
    } else if (has(".env.development")) {
      before.push({ label: "开发联调", value: ".env.development → 核对 Mock 开关与代理，修改后重启。" });
    }
    if (has("project.config.json")) more.push({ label: "应用配置", value: "project.config.json → 核对应用标识和开发端口。" });
    if (has("scripts/build.mjs") && hasScript(pkg, "build")) {
      more.push({ label: "构建前", value: "检查 Git 分支是否对应目标环境，集成部署还需核对宿主地址与授权。" });
    }
  } else if (template.advanced) {
    before.push({ label: "架构配置", value: key === "robot-monorepo"
      ? "核对工作区中的应用目录、依赖关系和启动顺序。"
      : "核对主应用与子应用的入口、端口和加载顺序。" });
    verify = key === "robot-monorepo" ? "确认目标工作区的应用可以独立启动。" : "从主应用进入子应用，检查资源加载和路由跳转。";
  } else {
    before.push({ label: "自定义仓库", value: "先检查 package.json 中的安装与启动脚本，再执行命令。" });
  }
  if (!before.length) before.push({ label: "项目配置", value: "请核对 package.json 和模板说明中的运行要求。" });
  if (!start) verify = "未声明 dev/start 启动脚本，请先查看 package.json 和模板说明。";
  return { name, template: template.name.replace(/\s*完整版$/, ""), manager, install: `${manager} install`, start, checks, before, verify, more };
}

const lockFiles = {
  bun: ["bun.lock", "bun.lockb"],
  pnpm: ["pnpm-lock.yaml"],
  npm: ["package-lock.json", "npm-shrinkwrap.json"],
  yarn: ["yarn.lock"],
};

function addRepeatCommand(guide: ProjectGuide, keep: unknown) {
  if (!Array.isArray(keep) || !keep.every(id => TOGGLES.some(toggle => toggle.id === id))) return;
  guide.more.push({ label: "复用选择", value: `robot create new-app --yes --keep ${keep.join(",") || "none"}` });
}

export async function readProjectContext(root: string) {
  if (!await fs.pathExists(root)) throw new Error("项目目录不存在，请检查路径。");
  const project = await fs.realpath(root);
  if (!(await fs.stat(project)).isDirectory()) throw new Error("请指定项目目录，不要传入文件路径。");
  const metadata = await projectJson(project, metadataFile);
  const key = metadata.template?.id;
  const catalog = getAllTemplates();
  if (metadata.schemaVersion !== 1 || metadata.createdBy !== "robot-cli" || typeof key !== "string"
    || (key !== "custom" && !Object.hasOwn(catalog, key))) {
    throw new Error(`无法识别 ${metadataFile}，请确认创建记录和 Robot CLI 版本。`);
  }
  const pkg: ProjectPackage = await projectJson(project, "package.json");
  const name = pkg.name ?? metadata.projectName;
  if (typeof name !== "string" || !/^(@[\w.-]+\/)?[\w.-]+$/.test(name)) throw new Error("请检查 package.json 中的项目名称。");
  const template = key === "custom" ? { key, name: "自定义 Git 模板" } : { key, ...catalog[key] };
  // v3.3.0 omitted the selected manager for projects without a runtime contract.
  const declared = typeof pkg.packageManager === "string" ? pkg.packageManager.split("@")[0] : pkg.packageManager;
  const locks = Object.entries(lockFiles).flatMap(([tool, files]) =>
    files.filter(file => fs.existsSync(path.join(project, file))).map(file => ({ tool, file })));
  const managers = new Set(locks.map(lock => lock.tool));
  const manager = declared ?? metadata.packageManager ?? metadata.runtime?.packageManager
    ?? (managers.size === 1 ? locks[0].tool : undefined) ?? catalog[key]?.runtime?.packageManager;
  if (typeof manager !== "string" || !["bun", "pnpm", "npm", "yarn"].includes(manager)) {
    throw new Error("无法确认包管理器，请在 package.json 中声明 packageManager。");
  }
  const caps = await readCapabilities(project, template, pkg.scripts);
  return { project, metadata, key, pkg, name, template, manager, caps, locks };
}

export async function readProjectGuide(root: string): Promise<ProjectGuide> {
  const { project, metadata, key, pkg, name, template, manager, caps } = await readProjectContext(root);
  const guide = await buildGuide(project, pkg, name, template, manager, caps, metadata.capabilities?.branding);
  if (key === "robot-admin") addRepeatCommand(guide, metadata.capabilities?.keep);
  const revision = metadata.template?.revision;
  if (typeof revision === "string" && commitId.test(revision)) {
    guide.more.push({ label: "固定模板", value: `创建时加 --ref ${revision} 复用同一提交。` });
  }
  return guide;
}

function displaySource(source: string): string {
  if (!source.includes("://")) return source.split(/[?#]/)[0];
  const prefix = source.match(/^(?:Git|Gitee):\s+/)?.[0] ?? "";
  try {
    const url = new URL(source.slice(prefix.length));
    url.username = url.password = url.search = url.hash = "";
    return prefix + url.href;
  } catch {
    return "自定义仓库";
  }
}

/** Keep provenance and first-run guidance with the generated project. */
export async function writeProjectGuide(
  root: string,
  name: string,
  template: SelectedTemplate,
  config: ProjectConfig,
  downloaded: DownloadedTemplate,
  selection?: TrimSelection,
  options?: { caps: Capabilities; branding: Branding },
): Promise<ProjectGuide> {
  const project = await fs.realpath(root);
  const pkg: ProjectPackage = await projectJson(project, "package.json");
  const pm = config.packageManager;
  const caps = options?.caps ?? await readCapabilities(project, template, pkg.scripts);
  const result = await buildGuide(project, pkg, name, template, pm, caps, options?.branding);
  const keep = selection?.mode === "custom" ? keptGroups(selection) : undefined;
  if (template.key === "robot-admin") addRepeatCommand(result, keep);
  const { before, start, install, verify, more, checks } = result;
  const repo = displaySource(template.repoUrl);
  const source = displaySource(downloaded.source || template.repoUrl);
  const bullet = (row: Hint) => `- **${row.label}**　${row.value}`;
  const guide = [
    `# ${config.title || name} · 项目启动指引`,
    "",
    `由 Robot CLI 使用 ${result.template} 创建。在项目目录运行 \`robot info --start\` 可重新查看当前启动指南。`,
    "",
    "## 启动前", "", ...before.map(bullet), "",
    "## 启动项目", "", "已有依赖时可跳过安装命令。", "",
    "```sh", install, ...(start ? [start] : []), "```", "",
    verify, "",
    "## 当前配置", "",
    `- **包名**　${name}`,
    ...(config.standards === false ? ["- **Git 提交工具**　未启用，保留代码检查。"] : []),
    `- **用途预设**　${selection ? getTrimSummary(selection) : "模板默认配置"}`,
    `- **Node.js**　${template.runtime?.node || pkg.engines?.node || "参考 package.json"}`,
    `- **包管理器**　${pm}${template.runtime?.packageManagerVersion ? ` ${template.runtime.packageManagerVersion}` : ""}`,
    "",
    ...(more.length ? ["## 按需配置", "", ...more.map(bullet), ""] : []),
    "## 检查项目", "",
    ...(checks.length ? ["```sh", ...checks, "```"] : ["请查看 package.json 中的检查与构建命令。"]),
    "",
    "## 模板来源", "",
    `- **仓库**　${repo}`,
    downloaded.ref ? `- **指定版本**　${downloaded.ref}` : `- **分支**　${template.branch || "main"}`,
    ...(downloaded.freshness ? [`- **版本核对**　${freshnessLabel[downloaded.freshness]}`] : []),
    `- **提交**　${downloaded.revision || "未提供（归档下载或旧缓存）"}`,
    `- **模板包版本**　${pkg.version || "未声明"}`,
    `- **下载来源**　${source}${downloaded.fromCache ? "（缓存）" : ""}`,
    ...(downloaded.cachedAt ? [`- **缓存时间**　${downloaded.cachedAt}`] : []),
    "- **创建记录**　.robot-cli/project.json", "",
  ].join("\n");
  await fs.outputJson(path.join(root, metadataFile), {
    schemaVersion: 1, createdBy: "robot-cli", createdAt: new Date().toISOString(),
    projectName: name, title: config.title || name, packageManager: pm,
    template: { id: template.key, repo, branch: downloaded.ref ? null : template.branch || "main", ref: downloaded.ref, version: pkg.version || null, revision: downloaded.revision || null },
    preset: selection?.mode || "full", runtime: template.runtime || null,
    capabilities: { platform: caps.platform, source: caps.source, branding: options?.branding, keep, h5Deploy: config.h5Deploy, standards: config.standards },
    download: { source, freshness: downloaded.freshness, fromCache: downloaded.fromCache || false, cachedAt: downloaded.cachedAt || null },
  }, { spaces: 2 });
  await fs.writeFile(path.join(root, "ROBOT_PROJECT.md"), guide);
  return result;
}
