import fs from "fs-extra";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readProjectGuide, writeProjectGuide } from "../src/project-guide";
import { getAllTemplates } from "../src/templates";
import type { PackageManager, SelectedTemplate } from "../src/types";

describe("项目启动指引", () => {
  let root: string;
  const file = (relative: string) => path.join(root, relative);
  const record = ".robot-cli/project.json";
  const markdown = () => fs.readFile(file("ROBOT_PROJECT.md"), "utf8");

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "robot-guide-"));
  });
  afterEach(async () => {
    await fs.remove(root);
  });

  async function generate(key: string, packageManager: PackageManager, scripts: Record<string, string>) {
    const template: SelectedTemplate = key === "custom"
      ? { key, name: "自定义模板", description: "", repoUrl: "https://user:secret@example.invalid/demo.git?token=secret", features: [], version: "full" }
      : { key, ...getAllTemplates()[key] };
    await fs.outputJson(file("package.json"), { name: "my-app", scripts });
    return writeProjectGuide(root, "my-app", template, {
      initGit: false, installDeps: false, packageManager, description: "", author: "",
    }, { path: root, source: `Git: ${template.repoUrl}` });
  }

  it("PC 指引与 Markdown 一致，重读时反映项目当前脚本", async () => {
    await fs.outputFile(file("envs/.env"), "TOKEN=private-value");
    await fs.outputFile(file("src/views/login/index.vue"), "");
    await fs.outputFile(file("src/router/permission.ts"), "");
    const created = await generate("robot-admin", "bun", { dev: "vite", typecheck: "vue-tsc", build: "vite build" });
    const guide = await readProjectGuide(root);
    expect(guide).toEqual(created);
    expect(guide).toMatchObject({ install: "bun install", start: "bun run dev", checks: ["bun run typecheck", "bun run build"] });
    const text = await markdown();
    expect(text).toContain("robot info --start");
    expect(text).toContain(`Git: ${getAllTemplates()["robot-admin"].repoUrl}`);
    expect(text).toContain("envs/.env");
    expect(text).toContain("envs/.env.development.local");
    expect(text).toContain("src/views/login/index.vue");
    expect(text).toContain("src/router/permission.ts");
    expect(text).not.toContain("LoginTitle/index.vue");
    expect(text).not.toContain("envs/.env.local");
    expect(text).toContain("登录后无菜单");
    expect(text).not.toMatch(/private-value|wl-mbase|H5/);
    for (const hint of [...guide.before, ...guide.more]) expect(text).toContain(hint.value);
    expect(text).toContain(guide.verify);
    await fs.writeJson(file("package.json"), { name: "@org/renamed", scripts: { start: "vite", "type-build": "tsc" } });
    expect(await readProjectGuide(root)).toMatchObject({ name: "@org/renamed", start: "bun run start", checks: ["bun run type-build"] });
  });

  it("H5 开发与部署预设独立，切换开发预设才改变登录提示", async () => {
    const profiles = file("build/app-profiles.json");
    await fs.outputFile(file("src/views/login/components/LoginTitle/index.vue"), "");
    await fs.outputJson(profiles, { defaultDeployment: "integrated", profiles: { demo: {} } });
    await fs.outputJson(file("build/environments.json"), { token: "private-value" });
    await generate("robot-h5", "pnpm", { dev: "vite", "type-check": "vue-tsc", "test:compat": "vitest run" });
    const demo = await readProjectGuide(root);
    expect(demo.checks).toEqual(["pnpm run type-check", "pnpm run test:compat"]);
    expect(demo.verify).toContain("Mock");
    expect(await markdown()).toContain("build/environments.json");
    expect(await markdown()).toContain("src/views/login/components/LoginTitle/index.vue");
    expect(await markdown()).not.toContain("src/router/permission.ts");
    expect(await markdown()).toContain("刷新时 404");
    expect(await markdown()).not.toMatch(/private-value|envs\/|VITE_AUTH_MODE/);
    expect(demo.more).toContainEqual({ label: "默认部署", value: expect.stringContaining("wl-mbase") });
    expect(demo.before.map(row => row.value).join(" ")).not.toContain("wl-mbase");
    await fs.writeJson(profiles, { defaultDeployment: "standalone", profiles: { demo: {} } });
    const standalone = await readProjectGuide(root);
    expect(standalone.more).toContainEqual({ label: "默认部署", value: expect.stringContaining("独立应用") });
    expect(standalone.verify).toContain("Mock");
    await fs.writeJson(profiles, { defaultDevelopment: "integrated" });
    const host = await readProjectGuide(root);
    expect(host.before[0].value).toContain("wl-mbase");
    expect(host.verify).toContain("免登");
    await fs.writeJson(profiles, { defaultDevelopment: "standalone" });
    expect((await readProjectGuide(root)).verify).toContain("测试账号");
  });

  it("旧版 H5 只指向已有的开发配置", async () => {
    await fs.outputFile(file(".env.development"), "TOKEN=private-value");
    await generate("robot-h5", "pnpm", { dev: "vite" });
    expect(await markdown()).toContain(".env.development");
    expect(await markdown()).not.toMatch(/private-value|build\/environments.json|wl-mbase/);
  });

  it("进阶模板区分多包工作区和主子应用", async () => {
    await generate("robot-monorepo", "bun", { dev: "vite" });
    expect((await readProjectGuide(root)).verify).toContain("工作区");
    await generate("robot-module-federation", "bun", { dev: "vite" });
    expect((await readProjectGuide(root)).verify).toContain("子应用");
    expect(await markdown()).not.toMatch(/Mock|wl-mbase/);
  });

  it("自定义模板保留选择的包管理器，不泄露来源凭据，不猜测缺失命令", async () => {
    await generate("custom", "yarn", { start: "  ", postinstall: "exit 1" });
    const guide = await readProjectGuide(root);
    expect(guide.start).toBeUndefined();
    expect(guide.install).toBe("yarn install");
    expect(guide.checks).toEqual([]);
    const metadata = await fs.readJson(file(record));
    expect(metadata.packageManager).toBe("yarn");
    expect(JSON.stringify(metadata)).not.toContain("secret");
    expect(await markdown()).toContain("未声明 dev/start");
    expect(await markdown()).not.toMatch(/secret|yarn run|Mock/);
  });

  it("旧项目依次识别当前声明、原模板运行要求或唯一锁文件", async () => {
    const old = { schemaVersion: 1, createdBy: "robot-cli", template: { id: "custom" }, projectName: "my-app" };
    await fs.outputJson(file(record), { ...old, runtime: { packageManager: "npm" } });
    await fs.writeJson(file("package.json"), { scripts: { start: "vite" } });
    expect((await readProjectGuide(root)).start).toBe("npm run start");
    await fs.writeJson(file(record), old);
    await fs.ensureFile(file("pnpm-lock.yaml"));
    expect((await readProjectGuide(root)).install).toBe("pnpm install");
    await fs.ensureFile(file("yarn.lock"));
    await expect(readProjectGuide(root)).rejects.toThrow("无法确认包管理器");
    await fs.writeJson(file("package.json"), { packageManager: "bun@1.5.0" });
    expect((await readProjectGuide(root)).install).toBe("bun install");
  });

  it("缺少或损坏的创建记录给出明确提示，不输出文件内容", async () => {
    await expect(readProjectGuide(file("missing"))).rejects.toThrow("项目目录不存在");
    await expect(readProjectGuide(root)).rejects.toThrow("找不到 .robot-cli/project.json");
    await fs.outputFile(file(record), "invalid-private-value");
    await expect(readProjectGuide(file(record))).rejects.toThrow("请指定项目目录");
    await expect(readProjectGuide(root)).rejects.toThrow(/^无法读取 .*JSON 文件。$/);
    await fs.writeJson(file(record), { schemaVersion: 1, createdBy: "robot-cli", template: { id: "constructor" } });
    await expect(readProjectGuide(root)).rejects.toThrow("无法识别");
  });

  it("拒绝包含控制字符的包名和伪造命令", async () => {
    await generate("custom", "npm", {});
    await fs.writeJson(file("package.json"), { name: "demo\ncommand" });
    await expect(readProjectGuide(root)).rejects.toThrow("项目名称");
    await fs.writeJson(file("package.json"), { name: "demo", packageManager: "npm && command" });
    await expect(readProjectGuide(root)).rejects.toThrow("包管理器");
  });
});
