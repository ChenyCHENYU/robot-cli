import fs from "fs-extra";
import path from "node:path";
import { START_COMMAND_MAP } from "./config";
import type { SelectedTemplate } from "./types";

type Template = Pick<SelectedTemplate, "key" | "startScript" | "branch" | "advanced">;
type Platform = "pc" | "h5" | "custom" | "advanced";
export type Capabilities = {
  platform: Platform;
  source: "defaults" | "manifest" | "unsupported";
  brand: boolean;
  brandMode?: "native-v1";
  start?: string;
  checks: string[];
  warning?: string;
};

const defaults: Record<Platform, string[]> = {
  pc: ["typecheck", "type-build", "build"],
  h5: ["type-check", "test:compat", "build"],
  custom: ["typecheck", "type-check", "test", "build"],
  advanced: ["typecheck", "type-check", "test", "build"],
};

export function platformOf(template: Template): Platform {
  if (template.advanced || template.branch) return "advanced";
  if (template.key === "robot-admin") return "pc";
  if (template.key === "robot-h5") return "h5";
  return "custom";
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

// These are script *names* for a guide. No manifest value is executed.
const scriptName = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,79}$/.test(value);

export function resolveCapabilities(template: Template, scripts: Record<string, unknown> = {}, declaration?: unknown): Capabilities {
  const platform = platformOf(template);
  const supportsBrand = platform === "pc" || platform === "h5";
  const available = (name: unknown): name is string =>
    scriptName(name) && Object.hasOwn(scripts, name) && typeof scripts[name] === "string" && !!scripts[name].trim();
  const result: Capabilities = {
    platform, source: "defaults", brand: supportsBrand,
    start: [template.startScript, START_COMMAND_MAP[template.key], "dev", "start"].find(available),
    checks: defaults[platform].filter(available),
  };
  if (declaration === undefined) return result;
  if (!object(declaration) || declaration.version !== 1 || declaration.platform !== platform
    || (declaration.brand !== undefined && typeof declaration.brand !== "boolean")
    || (declaration.brandMode !== undefined && declaration.brandMode !== "native-v1")
    || (declaration.startScript !== undefined && !scriptName(declaration.startScript))
    || (declaration.checkScripts !== undefined && (!Array.isArray(declaration.checkScripts)
      || declaration.checkScripts.length > 16 || !declaration.checkScripts.every(scriptName)))) {
    return { ...result, source: "unsupported", brand: false,
      warning: "模板能力声明不兼容，已保留模板原有品牌，命令按 package.json 推断。" };
  }
  result.source = "manifest";
  result.brand = supportsBrand && declaration.brand !== false;
  if (result.brand && declaration.brandMode === "native-v1") result.brandMode = "native-v1";
  if (available(declaration.startScript)) result.start = declaration.startScript;
  if (Array.isArray(declaration.checkScripts)) {
    result.checks = [...new Set(declaration.checkScripts.filter(available))];
  }
  return result;
}

/** An optional extension to the existing manifest. Required initializer checks stay separate. */
export async function readCapabilities(root: string, template: Template, scripts?: Record<string, unknown>): Promise<Capabilities> {
  const file = path.join(root, "template.manifest.json");
  let declaration: unknown;
  try {
    const stats = await fs.lstat(file);
    if (!stats.isFile() || stats.size > 512 * 1024) return resolveCapabilities(template, scripts, null);
    const manifest: unknown = await fs.readJson(file);
    if (object(manifest) && Object.hasOwn(manifest, "robotCli")) {
      declaration = manifest.schemaVersion === 1 ? manifest.robotCli : null;
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") declaration = null;
  }
  return resolveCapabilities(template, scripts, declaration);
}
