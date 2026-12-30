import fs from "fs-extra";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Capabilities } from "./capabilities";
import { pcBrand, pcFiles } from "./brand/pc";
import { h5Brand, h5Files } from "./brand/h5";

export const brandFile = "src/brand.config.json";
const clientFile = "src/robot-brand.ts";
const pluginFile = "vite.config.brand.ts";
const title = "__ROBOT_BRAND_TITLE__";

export type Branding = "configured" | "disabled" | "unavailable";

function once(source: string, before: string, after: string): string {
  if (!source.includes(before) || source.indexOf(before) !== source.lastIndexOf(before))
    throw new Error("未识别的品牌入口");
  return source.replace(before, () => after);
}

function shell(html: string, pc: boolean) {
  if (html.includes(title)) throw new Error("模板已有品牌入口");
  if (pc) {
    if (!html.includes('class="app-loading__mark"') || !html.includes('<g class="app-loading__mascot">'))
      throw new Error("未知的加载界面");
    html = once(html, "<title>%VITE_APP_TITLE%</title>", "<title>" + title + "</title>");
    return once(html, 'class="app-loading__brand">Robot Admin</span>', 'class="app-loading__brand">' + title + '</span>');
  }
  if (!html.includes("<%- shellLogo %>")) throw new Error("未知的移动加载界面");
  html = once(html, "<title> <%= title %> </title>", "<title>" + title + "</title>");
  html = once(html, 'name="apple-mobile-web-app-title" content="Robot H5"', 'name="apple-mobile-web-app-title" content="' + title + '"');
  html = once(html, 'aria-label="Robot H5 正在加载"', 'aria-label="' + title + ' 正在加载"');
  // setup-project has already filled this field with the escaped product name.
  const brands = html.match(/<div class="shell-brand">[^<]*<\/div>/g);
  if (brands?.length !== 1) throw new Error("未识别的移动端品牌展示");
  html = once(html, brands[0], '<div class="shell-brand">' + title + '</div>');
  return once(html, 'class="shell-footer-text">Powered by Robot</div>', 'class="shell-footer-text">__ROBOT_BRAND_FOOTER__</div>');
}

function vite(source: string, pc: boolean) {
  if (source.includes("robotBrandPlugin")) throw new Error("已有品牌插件");
  const anchor = pc ? "...consolePlugins," : "plugins: [localIconsPlugin(),";
  const updated = once(source, anchor, pc
    ? "robotBrandPlugin(),\n        ...consolePlugins,"
    : "plugins: [robotBrandPlugin(), localIconsPlugin(),");
  return "import { robotBrandPlugin } from './vite.config.brand.ts'" + (pc ? "\n" : ";\n") + updated;
}

async function readSource(root: string, relative: string) {
  const file = path.join(root, relative);
  try {
    if (!(await fs.lstat(file)).isFile() || await fs.realpath(file) !== file)
      throw new Error("不支持链接文件");
    return await fs.readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

// Native templates own the views and build hooks. Only the display name belongs to CLI setup.
async function configureNative(project: string, name: string): Promise<Branding> {
  let settings: Record<string, unknown>;
  try {
    const raw = await readSource(project, brandFile);
    if (!raw || !name.trim()) return "unavailable";
    settings = JSON.parse(raw);
    if (!settings || typeof settings !== "object" || Array.isArray(settings)
      || typeof settings.title !== "string" || !settings.title.trim()
      || !["subtitle", "logo", "copyright"].every(key => typeof settings[key] === "string"))
      return "unavailable";
    for (const file of [clientFile, pluginFile]) {
      if (!(await readSource(project, file))?.trim()) return "unavailable";
    }
  } catch {
    return "unavailable";
  }
  if (settings.title !== name) {
    await fs.writeJson(path.join(project, brandFile), { ...settings, title: name }, { spaces: 2 });
  }
  return "configured";
}

/** Plan every edit against a known, newly copied template before changing any file. */
export async function applyBrand(root: string, caps: Capabilities, name: string, enabled = true): Promise<Branding> {
  if (!enabled || !caps.brand || !["pc", "h5"].includes(caps.platform)) return "disabled";
  const project = await fs.realpath(root);
  if (caps.brandMode === "native-v1") return configureNative(project, name);
  const pc = caps.platform === "pc";
  let changes: Map<string, string>;
  try {
    for (const file of [clientFile, pluginFile, brandFile]) {
      if ((await readSource(project, file)) !== undefined) return "unavailable";
    }
    const files = new Map<string, string>();
    const store = "src/stores/user/index.ts";
    for (const file of [...(pc ? [...pcFiles, store] : h5Files), "index.html", "vite.config.ts"]) {
      const content = await readSource(project, file);
      if (content !== undefined) files.set(file, content);
    }
    changes = pc ? pcBrand(files) : h5Brand(files);
    changes.set("index.html", shell(files.get("index.html") ?? "", pc));
    changes.set("vite.config.ts", vite(files.get("vite.config.ts") ?? "", pc));
    const userStore = files.get(store);
    const logout = "document.title = import.meta.env.VITE_APP_TITLE";
    if (userStore?.includes(logout)) {
      if (userStore.includes("robotBrand")) return "unavailable";
      changes.set(store, "import { robotBrand } from '@/robot-brand'\n" +
        once(userStore, logout, "document.title = robotBrand.title"));
    }
  } catch {
    // Branding is optional. Unknown template versions keep all their original views.
    return "unavailable";
  }
  const assets = fileURLToPath(new URL("../templates/brand/", import.meta.url));
  await fs.copyFile(path.join(assets, "robot-brand.ts"), path.join(project, clientFile), fs.constants.COPYFILE_EXCL);
  await fs.copyFile(path.join(assets, pluginFile), path.join(project, pluginFile), fs.constants.COPYFILE_EXCL);
  await fs.writeFile(path.join(project, brandFile), JSON.stringify({
    title: name, subtitle: "", logo: "", copyright: "",
  }, null, 2) + "\n", { flag: "wx" });
  for (const [file, content] of changes) await fs.writeFile(path.join(project, file), content);
  return "configured";
}
