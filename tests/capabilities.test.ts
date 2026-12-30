import fs from "fs-extra";
import path from "node:path";
import os from "node:os";
import { beforeEach, afterEach, describe, it, expect } from "vitest";
import { applyBrand, brandFile } from "../src/brand";
import { readCapabilities, resolveCapabilities } from "../src/capabilities";
import { readProjectGuide } from "../src/project-guide";
import { keepSelection, keptGroups } from "../src/trimmer";
import { robotBrandPlugin } from "../templates/brand/vite.config.brand";

const scripts = { dev: "vite", "dev:local": "vite --mode local", check: "tsc", build: "vite build", empty: "   " };
const template = { key: "robot-admin" };
const declared = { version: 1, platform: "pc" };
let root: string;
beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "robot-brand-test-")));
});
afterEach(() => fs.remove(root));

describe("optional template capabilities", () => {
  it("uses existing scripts without requiring a manifest or creating files", async () => {
    expect(await readCapabilities(root, template, scripts)).toMatchObject({
      source: "defaults", brand: true, start: "dev", checks: ["build"],
    });
    expect(await fs.readdir(root)).toEqual([]);
  });

  it("advertises only real scripts and reloads them for info without running them", async () => {
    const robotCli = { ...declared, startScript: "dev:local", checkScripts: ["check", "check", "unknown", "empty"] };
    await fs.writeJson(path.join(root, "template.manifest.json"), { schemaVersion: 1, robotCli });
    await fs.outputJson(path.join(root, ".robot-cli/project.json"), {
      schemaVersion: 1, createdBy: "robot-cli", template: { id: template.key }, packageManager: "bun",
    });
    const file = path.join(root, "package.json");
    await fs.writeJson(file, { name: "demo", scripts });
    expect(await readProjectGuide(root)).toMatchObject({ start: "bun run dev:local", checks: ["bun run check"] });
    await fs.writeJson(file, { name: "demo", scripts: { dev: "exit 1" } });
    expect(await readProjectGuide(root)).toMatchObject({ start: "bun run dev", checks: [] });
  });

  it.each([{ version: 2 }, { platform: "h5" }, { startScript: "dev && run" }, { checkScripts: ["--version"] }, { brand: "false" }, { brandMode: "future" }])("refuses unsafe declarations %j", delta => {
    expect(resolveCapabilities(template, scripts, { ...declared, ...delta })).toMatchObject({
      source: "unsupported", start: "dev", brand: false, checks: ["build"],
    });
  });

  it("allows opting out and cannot enable PC edits for arbitrary projects", () => {
    expect(resolveCapabilities(template, scripts, { ...declared, brand: false }).brand).toBe(false);
    expect(resolveCapabilities({ key: "custom" }, scripts, { ...declared, platform: "custom", brand: true }).brand).toBe(false);
    expect(resolveCapabilities({ ...template, branch: "micro-app" }).brand).toBe(false);
    expect(resolveCapabilities({ key: "robot-h5" }).platform).toBe("h5");
  });

  it("does not follow a manifest symlink or fall back to an unsafe declaration", async () => {
    const original = path.join(root, "unrelated.json");
    await fs.writeJson(original, { schemaVersion: 1, robotCli: declared });
    await fs.symlink(original, path.join(root, "template.manifest.json"));
    expect(await readCapabilities(root, template)).toMatchObject({ brand: false, source: "unsupported" });
  });

  it("retains a changed template in its entirety when an adapter cannot match", async () => {
    await fs.outputFile(path.join(root, "src/views/login/index.vue"), "<template>custom</template>");
    await fs.writeFile(path.join(root, "index.html"), "custom");
    expect(await applyBrand(root, resolveCapabilities(template), "Market")).toBe("unavailable");
    expect(await fs.readFile(path.join(root, "index.html"), "utf8")).toBe("custom");
    expect(await fs.readdir(path.join(root, "src"))).toEqual(["views"]);
  });

  it.each([["pc", "robot-admin"], ["h5", "robot-h5"]])("updates only native %s title", async (platform, key) => {
    const robotCli = { version: 1, platform, brandMode: "native-v1" };
    await fs.writeJson(path.join(root, "template.manifest.json"), { schemaVersion: 1, robotCli });
    const caps = await readCapabilities(root, { key });
    expect(caps).toMatchObject({ brand: true, brandMode: "native-v1", source: "manifest" });
    const config = { title: "Robot", subtitle: "A", copyright: "B", logo: "mark.svg", extra: { a: 1 } };
    const file = path.join(root, brandFile);
    await fs.outputJson(file, config);
    const untouched = ["src/robot-brand.ts", "vite.config.brand.ts", "index.html", "src/views/login/index.vue"];
    for (const part of untouched) await fs.outputFile(path.join(root, part), "future template");
    expect(await applyBrand(root, caps, "Disabled", false)).toBe("disabled");
    expect(await fs.readJson(file)).toEqual(config);
    const title = "Robot & <Team>";
    expect(await applyBrand(root, caps, title)).toBe("configured");
    expect(await fs.readJson(file)).toEqual({ ...config, title });
    for (const part of untouched) expect(await fs.readFile(path.join(root, part), "utf8")).toBe("future template");
  });

  it("rejects incomplete or linked native files without falling back to source edits", async () => {
    const caps = resolveCapabilities(template, {}, { ...declared, brandMode: "native-v1" });
    const file = path.join(root, brandFile);
    const config = { title: "Robot", subtitle: "", copyright: "", logo: "" };
    await fs.outputJson(file, config);
    expect(await applyBrand(root, caps, "Ignored")).toBe("unavailable");
    for (const part of ["src/robot-brand.ts", "vite.config.brand.ts"]) await fs.outputFile(path.join(root, part), "native");
    for (const invalid of ["{", "null", "[]", "{}", JSON.stringify({ ...config, title: " " })]) {
      await fs.writeFile(file, invalid);
      expect(await applyBrand(root, caps, "Ignored")).toBe("unavailable");
      expect(await fs.readFile(file, "utf8")).toBe(invalid);
    }
    await fs.unlink(file);
    const target = path.join(root, "settings.json");
    await fs.outputJson(target, config);
    await fs.symlink(target, file);
    expect(await applyBrand(root, caps, "Ignored")).toBe("unavailable");
    expect(await fs.readJson(target)).toEqual(config);
  });

  it("does not overwrite project-owned branding or mutate on opt-out", async () => {
    const file = path.join(root, brandFile);
    await fs.outputJson(file, { title: "Existing" });
    expect(await applyBrand(root, resolveCapabilities(template), "Ignored")).toBe("unavailable");
    expect(await applyBrand(root, resolveCapabilities(template), "Ignored", false)).toBe("disabled");
    expect(await fs.readJson(file)).toEqual({ title: "Existing" });
  });
});

describe("generated Vite plugin", () => {
  const html = '<title>__ROBOT_BRAND_TITLE__</title><svg class="shell-logo"><rect/></svg><div>__ROBOT_BRAND_FOOTER__</div>';
  const render = async (logo = "", page = html) => {
    const plugin = robotBrandPlugin();
    plugin.configResolved({ root, base: "/company/app/" });
    await fs.outputJson(path.join(root, brandFile), {
      title: 'A $& <b> "云" %BASE_URL%', subtitle: "", logo, copyright: "X & Y",
    });
    return plugin.transformIndexHtml.handler(page);
  };

  it("escapes interpolated HTML, handles replacement syntax and keeps the default animation", async () => {
    const output = await render();
    expect(output).toContain("A $&amp; &lt;b&gt; &quot;云&quot; &#37;BASE_URL&#37;");
    expect(output).toContain("<rect/>");
    expect(output).toContain("X &amp; Y");
    expect(output).not.toContain("__ROBOT_");
  });

  it("preserves the PC loading animation around the custom logo", async () => {
    await fs.outputFile(path.join(root, "public/brand/mark.svg"), "<svg/>");
    const output = await render("brand/mark.svg", '<title>__ROBOT_BRAND_TITLE__</title><svg class="app-loading__mark"><g class="app-loading__orbit"></g><g class="app-loading__mascot"><g><path/></g></g></svg>');
    expect(output).toContain('class="app-loading__orbit"');
    expect(output).toContain('<g class="app-loading__mascot"><image href="/company/app/brand/mark.svg"');
    expect(output).not.toContain("<path/>");
  });

  it("uses the Vite base exactly once for a custom logo", async () => {
    await fs.outputFile(path.join(root, "public/brand/mark.svg"), "<svg/>");
    const output = await render("brand/mark.svg");
    expect(output).toContain('href="/company/app/brand/mark.svg"');
    expect(output).not.toContain("<rect/>");
  });

  it.each(["/logo.svg", "https://host/asset.png", "../image.png", "missing.png", "name.svg?test", "foo.js"])("rejects unsupported logo %s", async logo => {
    await expect(render(logo)).rejects.toThrow("public");
  });
});

describe("repeatable PC feature selection", () => {
  it("deduplicates groups in wizard order and preserves an empty selection", () => {
    expect(keptGroups(keepSelection("sys-manage, demo,demo"))).toEqual(["demo", "sys-manage"]);
    expect(keptGroups(keepSelection("none"))).toEqual([]);
  });
  it.each(["", "demo,none", "unknown", "demo,"])("rejects invalid feature lists %s", input => {
    expect(() => keepSelection(input)).toThrow("--keep");
  });
});
