import fs from "fs-extra";
import path from "node:path";
import { brandFile } from "./brand";
import { projectJson, readProjectContext } from "./project-guide";
import { isVersionSupported } from "./template-runtime";

export interface Check {
  name: string;
  status: "ok" | "info" | "warn" | "error";
  detail: string;
}

// Local files only. Don't load Vite, package manager plugins or the project's code.
async function localFile(root: string, file: string) {
  const target = path.join(root, file);
  try {
    return await fs.realpath(target) === target && (await fs.stat(target)).isFile();
  } catch {
    return false;
  }
}

async function checkBrand(root: string): Promise<Check> {
  const name = "品牌配置";
  const settings = await projectJson(root, brandFile).catch(() => null);
  if (!settings || !["title", "subtitle", "logo", "copyright"].every(k => typeof settings[k] === "string") || !settings.title.trim())
    return { name, status: "error", detail: brandFile + " 应包含 title、subtitle、logo、copyright 四个文字字段，title 不能为空。" };

  const logo = settings.logo;
  if (logo && (!/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(?:svg|png|webp|jpe?g)$/i.test(logo)
      || !await localFile(root, "public/" + logo)))
    return { name, status: "error", detail: "请核对 public 下的本地 Logo，使用相对路径（如 brand/logo.svg）或留空。" };
  for (const file of ["src/robot-brand.ts", "vite.config.brand.ts"]) {
    if (!await localFile(root, file))
      return { name, status: "error", detail: "请从项目版本记录恢复 " + file + "。" };
  }
  return { name, status: "ok", detail: brandFile + (logo ? " · public/" + logo : " · 使用模板原有标识") };
}

async function hasInstallFiles(root: string, manager: string) {
  if (manager === "yarn" && await localFile(root, ".pnp.cjs")) return true;
  const modules = path.join(root, "node_modules");
  try {
    if (!(await fs.lstat(modules)).isDirectory()) return false;
    return (await fs.readdir(modules)).some(file => !file.startsWith("."));
  } catch {
    return false;
  }
}

export async function inspectProject(root: string): Promise<Check[]> {
  const { project, metadata, key, pkg, name, manager, caps, locks, template } = await readProjectContext(root);
  const checks: Check[] = [];
  const add = (name: string, status: Check["status"], detail: string) => checks.push({ name, status, detail });
  const standard = caps.platform === "pc" || caps.platform === "h5";
  const record = metadata.capabilities;
  const wrongPlatform = (record?.platform !== undefined && record.platform !== caps.platform)
    || (caps.platform !== "pc" && record?.keep !== undefined);
  add("创建记录", wrongPlatform ? "error" : "ok", name + " · " + key
    + (wrongPlatform ? " · 平台或可选功能不匹配，请核对 .robot-cli/project.json。" : ""));
  if (caps.warning) add("模板声明", "warn", "请核对 template.manifest.json 的 robotCli，当前按 package.json 推断命令。");

  const node = pkg.engines?.node ?? metadata.runtime?.node;
  if (node && !process.versions.bun) {
    const ok = typeof node === "string" && isVersionSupported(process.versions.node, node);
    add("Node.js", ok ? "ok" : "error", process.versions.node + (ok ? "" : " · 请核对项目 engines.node 并切换到兼容版本。"));
  }

  const required = "runtime" in template ? template.runtime?.packageManager : undefined;
  const conflict = [required, metadata.runtime?.packageManager, metadata.packageManager].some(value => value && value !== manager);
  if (conflict)
    add("包管理器", standard ? "error" : "warn", "请核对 package.json 和创建记录。" + (required ? "模板要求 " + required + "。" : ""));
  const lockOk = locks.length === 1 && locks[0].tool === manager;
  add("锁文件", lockOk ? "ok" : "warn", manager + " · " + (locks.map(item => item.file).join("、") || "未发现锁文件")
    + (lockOk ? "" : "。请与团队确认应使用的锁文件。"));

  if (!conflict && [pkg.dependencies, pkg.devDependencies].some(deps => deps && Object.keys(deps).length)) {
    const found = await hasInstallFiles(project, manager);
    add("项目依赖", found ? "info" : "warn", found ? "已发现安装目录或 PnP 文件，未校验每个依赖。"
      : "未发现安装结果。确认包管理器和脚本后运行 " + manager + " install。");
  }
  if (caps.start) add("启动脚本", "ok", conflict ? caps.start : manager + " run " + caps.start);
  else add("启动脚本", standard ? "error" : "warn", "未找到启动入口，请核对 package.json 的 scripts 与模板说明。");
  if (caps.checks.length && !conflict) add("检查脚本", "info", caps.checks.map(script => manager + " run " + script).join(" · "));
  if (standard && record?.branding === "configured") checks.push(await checkBrand(project));
  if (standard && record?.branding === "unavailable")
    add("品牌配置", "warn", "创建时未识别品牌入口，保留了模板原有展示。请核对 ROBOT_PROJECT.md 和模板版本。");
  return checks;
}
