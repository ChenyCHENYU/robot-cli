import { version as VERSION } from "../package.json";
import chalk from "chalk";
import * as p from "./interaction";
import { Command, Option } from "commander";
import { keepOptions } from "./trim-options";
import {
  getAvailableTemplates,
  getAllTemplates,
  getRecommendedTemplates,
  searchTemplates,
} from "./templates";
import type { CreateOptions, TemplateConfig } from "./types";


function templateStatusBadge(template: TemplateConfig): string {
  const badges: string[] = [];
  if (template.status === "beta") badges.push(chalk.magenta("Beta"));
  return badges.length ? `  ${badges.join(" · ")}` : "";
}

async function showMainMenu(): Promise<void> {
  p.intro("项目工具箱", VERSION);
  const action = await p.select({
    message: "需要做什么？",
    options: [
      { value: "create", label: "创建项目", hint: "PC 管理端 / 移动端" },
      { value: "list", label: "浏览模板", hint: "查看用途与创建命令" },
      { value: "search", label: "搜索模板", hint: "按名称或功能查找" },
      { value: "info", label: "查看启动指引", hint: "读取当前项目的启动命令和配置位置" },
      { value: "doctor", label: "检查开发环境", hint: "Node、包管理器与网络" },
      { value: "exit", label: "退出" },
    ],
  });

  if (p.isCancel(action) || action === "exit") {
    p.outro(chalk.dim("已退出"));
    return;
  }

  switch (action) {
    case "create": {
      const { createProject } = await import("./create");
      await createProject(undefined, {});
      break;
    }
    case "list":
      showTemplateList({});
      break;
    case "search":
      await searchInteractive();
      break;
    case "info":
      await showProjectInfo(".", true);
      break;
    case "doctor": {
      const { runDoctor } = await import("./doctor");
      await runDoctor();
      break;
    }
  }
}

function showTemplateList(options: { recommended?: boolean; all?: boolean }): void {
  const templates = options.recommended
    ? getRecommendedTemplates()
    : options.all ? getAllTemplates() : getAvailableTemplates();
  const entries = Object.entries(templates);
  const title = options.recommended ? "推荐起点" : options.all ? "模板与规划" : "可用模板";

  showCatalogue(title, entries);
  if (!options.all && !options.recommended) {
    console.log(chalk.dim("使用 robot list --all 查看尚未上线的规划。\n"));
  }
}

async function searchInteractive(): Promise<void> {
  const keyword = await p.text({
    message: "输入名称、技术或功能：",
    validate: (input) => input?.trim() ? undefined : "请输入关键词",
  });
  if (p.isCancel(keyword)) return;
  showSearchResults(keyword);
}

function showSearchResults(keyword: string, includePlanned = false): void {
  const results = searchTemplates(keyword, { includePlanned });
  const entries = Object.entries(results);
  console.log();
  if (entries.length === 0) {
    console.log(chalk.yellow(`未找到与「${keyword}」相关的${includePlanned ? "模板或规划" : "可用模板"}。`));
    console.log(chalk.dim("使用 robot list 浏览模板，或 search <关键词> --all 查看规划。\n"));
    return;
  }

  showCatalogue(`搜索 · ${keyword}`, entries);
}

function showCatalogue(title: string, entries: [string, TemplateConfig][]): void {
  p.intro(title, VERSION);
  console.log();
  const groups = ["项目模板", "高级架构", "规划中"];
  const group = (t: TemplateConfig) => t.status === "coming-soon" ? 2 : t.advanced ? 1 : 0;
  for (const [i, name] of groups.entries()) {
    const items = entries.filter(([, t]) => group(t) === i);
    if (!items.length) continue;
    console.log(chalk.magentaBright.bold("  ▸ " + name));
    for (const [key, t] of items) {
      const runtime = t.runtime;
      const tool = runtime?.packageManager;
      const badges = templateStatusBadge(t);
      const detail = tool ? [tool, runtime?.packageManagerVersion, "· Node", runtime?.node].join(" ") : t.description;
      console.log("    " + chalk.bold(t.name.replace(/\s*完整版$/, "")) + badges);
      console.log("    " + chalk.dim(detail));
      console.log("    " + (i === 2 ? chalk.dim("暂不支持创建") : chalk.cyan(`robot create my-app -t ${key}`)) + "\n");
    }
  }
}

async function showProjectInfo(root: string, start: boolean): Promise<void> {
  const { readProjectGuide } = await import("./project-guide");
  const guide = await readProjectGuide(root);
  p.intro(start ? "启动指引" : "项目信息", VERSION);
  console.log("\n  " + chalk.bold(guide.name) + chalk.dim(`  ·  ${guide.template}  ·  ${guide.manager}`));
  if (root !== ".") p.log.info("请在指定的项目目录中运行下方命令。");
  p.startup(guide);
  if (!start) {
    if (guide.more.length) p.note(guide.more.map(h => h.label + "  " + h.value).join("\n"), "按需配置");
    if (guide.checks.length) p.note(guide.checks.join("\n"), "项目检查");
  }
  p.outro("依赖已安装可跳过 install。创建时的记录见 ROBOT_PROJECT.md。");
}

async function notifyUpdate(): Promise<void> {
  const { checkForUpdates } = await import("./utils");
  const newVersion = await checkForUpdates("@agile-team/robot-cli", VERSION).catch(() => null);
  if (!newVersion) return;
  console.log(chalk.dim(`\n有新版本 ${VERSION} → ${newVersion}`));
  console.log(chalk.dim("更新：bun add -g @agile-team/robot-cli\n"));
}

type ParsedCreateOptions = Omit<CreateOptions, "noCache"> & { cache?: boolean };

export function createProgram(): Command {
  const program = new Command();
  program
    .name("robot")
    .description("Robot CLI · 从真实项目模板开始")
    .option("--no-color", "关闭彩色输出")
    .hook("preAction", () => { if (!program.opts().color) chalk.level = 0; })
    .version(VERSION, "-v, --version", "查看 CLI 版本")
    .helpOption("-h, --help", "查看帮助")
    .showHelpAfterError("\n运行 robot --help 查看可用命令。")
    .showSuggestionAfterError()
    .addHelpText("after", `\n常用命令：\n  robot create                       交互式创建\n  robot create my-app --yes           使用 PC 管理端精简预设\n  robot info --start                 回看当前项目的启动指引\n  robot list                         查看可用模板\n  robot create --help                 查看创建选项\n`);

  program
    .command("create [project-name]")
    .description("创建 PC 或移动端项目")
    .option("-t, --template <name>", "指定模板，例如 robot-admin、robot-h5")
    .option("-y, --yes", "使用默认值，无需交互确认")
    .addOption(new Option("--preset <mode>", "PC 管理端预设：精简、完整或自定义").choices(["lite", "full", "custom"]))
    .addOption(new Option("--package-manager <name>", "指定模板支持的包管理器").choices(["bun", "pnpm", "yarn", "npm"]))
    .option("--title <title>", "应用展示名称")
    .option("--no-brand", "保留模板原有品牌展示，仍写入项目标题")
    .addOption(new Option("--h5-deploy <mode>", "H5 默认部署方式，开发时仍用本地演示").choices(["standalone", "integrated"]))
    .option("--no-standards", "仅 H5，关闭模板可选 Git 提交工具，保留代码检查")
    .option("--keep <groups>", `PC 自定义保留项。可用 ${keepOptions}。逗号分隔，全部取消用 none`)
    .option("--description <description>", "项目描述")
    .option("--author <author>", "项目作者")
    .option("--no-git", "跳过 Git 初始化")
    .option("--skip-install", "跳过依赖安装")
    .option("--dry-run", "预览创建计划，不写入项目")
    .option("--from <url>", "从自定义 Git 仓库创建")
    .option("--ref <tag-or-sha>", "固定模板的 Git 标签或完整提交号，失败时不切换版本")
    .option("--no-cache", "绕过模板缓存，重新下载")
    .option("--advanced", "显示 Monorepo、微前端等高级架构入口")
    .addHelpText("after", `
示例：
  robot create my-admin --yes --skip-install
  robot create my-admin --yes --preset full --no-git
  robot create my-admin --yes --keep dashboard,sys-manage
  robot create mobile-app -t robot-h5 --yes --title "现场作业"
  robot create mobile-web -t robot-h5 --h5-deploy standalone --yes
  robot create my-app --yes --dry-run
  robot create --advanced

自动化或重定向输入请加 --yes。自定义 PC 功能时可用 --keep 指定保留项。
`)
    .action(async (projectName: string | undefined, parsed: ParsedCreateOptions) => {
      const { cache, brand, standards, ...rest } = parsed;
      const options: CreateOptions = {
        ...rest,
        ...(brand === false ? { brand: false } : {}),
        ...(standards === false ? { standards: false } : {}),
        ...(cache === false ? { noCache: true } : {}),
      };
      const { createProject } = await import("./create");
      const created = await createProject(projectName, options);
      if (created === true && process.stdin.isTTY && process.stdout.isTTY && !options.dryRun && !options.yes) {
        await notifyUpdate();
      }
    });

  program
    .command("list")
    .description("浏览可用模板与用途")
    .option("-r, --recommended", "只显示默认推荐起点")
    .option("-a, --all", "同时显示尚未上线的规划")
    .action((options: { recommended?: boolean; all?: boolean }) => showTemplateList(options));

  program
    .command("search <keyword>")
    .description("按名称、技术或功能查找模板")
    .option("-a, --all", "搜索范围包含尚未上线的规划")
    .action((keyword: string, options: { all?: boolean }) => showSearchResults(keyword, options.all));

  program
    .command("info [path]")
    .description("读取已生成项目的启动指引、配置与检查命令")
    .option("--start", "仅显示启动与首次验证步骤")
    .action((root: string | undefined, options: { start?: boolean }) => showProjectInfo(root || ".", Boolean(options.start)));

  program
    .command("doctor")
    .description("检查开发环境")
    .option("-t, --template <name>", "按指定模板检查 Node 与包管理器要求")
    .option("--clear-cache", "清理模板缓存")
    .option("--project [path]", "只读检查已生成的项目，默认当前目录")
    .action(async (options: { clearCache?: boolean; template?: string; project?: boolean | string }) => {
      const { runDoctor } = await import("./doctor");
      await runDoctor(options);
    });

  return program;
}

export async function main(argv = process.argv): Promise<void> {
  const program = createProgram();
  if (argv.length <= 2) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      program.outputHelp();
      return;
    }
    await showMainMenu();
    return;
  }
  await program.parseAsync(argv);
}
