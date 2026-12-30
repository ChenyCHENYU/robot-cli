import { compileScript, compileTemplate, parse } from "@vue/compiler-sfc";
import { describe, expect, it } from "vitest";
import { pcBrand, pcFiles } from "../src/brand/pc";

const [login, route, menu, layout, footer, menuSpec, loadingSpec] = pcFiles;
const loginPage = `<template>
  <!-- <C_Login title="Robot Admin" /> -->
  <div>
    <Spline :paused="captchaVisible" />
    <C_Login title="Robot Admin" subtitle="欢迎回来，登录后开启从容的一天"
      :captcha-verifier="verify" @submit="submitLogin">
      <template #password-fields><span>验证账号</span></template>
    </C_Login>
    <span title="Robot Admin">Robot Admin</span>
  </div>
</template>
<script setup lang="ts">
  // Robot Admin
  const audit = 'title="Robot Admin"'
</script>`;
const guard = [
  "// const DEFAULT_TITLE = 'Robot Admin'",
  "const DEFAULT_TITLE = 'Robot Admin'",
  "const audit = 'Robot Admin'",
  "const setPageTitle = ({title}: RouteMeta) => {",
  "  document.title = typeof title === 'string' && title ? `${title} | ${DEFAULT_TITLE}` : DEFAULT_TITLE",
  "}",
  "router.beforeEach(to => isPreviewPath(to.path) || authorize(to))",
].join("\n");
const top = `<template><div>
  <img v-if="reduceMotion || videoFailed" class="menu-top__logo" :src="logoPoster" />
  <video v-else class="menu-top__logo" src="/menu-logo.webm" @error="videoFailed = true"></video>
  <span class="menu-top__title">Robot Admin</span>
  <span class="menu-top__subtitle">机器人管理系统</span>
  <span class="sr-only">Robot Admin</span>
</div></template>
<script setup lang="ts">const logoPoster = '/menu-logo-poster.png'</script>`;
const bridge = `export function useLayoutBridge() {
  const context = createLayoutContext({
    brand: {
      name: 'Robot Admin',
      subtitle: '机器人管理系统',
      get logoSrc() { return staticLogo.value ? '/menu-logo-poster.png' : '/menu-logo.webm' },
      get logoType(): 'image' | 'video' { return staticLogo.value ? 'image' : 'video' },
      get homePath() { return getAuthorizedLandingPath(permissionStore.authMenuList) }
    },
    other: { name: 'Robot Admin' }
  })
  return provideLayoutContext(context)
}`;
const staticTop = top.replace(':src="logoPoster"', `:src="reduceMotion ? '/robot-admin.svg' : logoPoster"`);
const staticBridge = bridge.replace("/menu-logo-poster.png", "/robot-admin.svg");
const bottom = `<template><NLayoutFooter>
  <!-- 底部内容 -->
  Copyright MIT © 2025 by CHENY
</NLayoutFooter></template>
<script setup lang="ts">defineOptions({ name: 'C_Footer' })</script>`;
const menuSuite = `import { afterEach, expect, test, vi } from 'vitest'
import MenuBrand from '@/components/global/C_MenuTop/index.vue'
const theme = reactive({ menuTheme: 'signature' })
test('折叠', () => {
  expect(wrapper.get('.menu-top__title').text()).toBe('Robot Admin')
  expect(wrapper.get('video').element.tagName).toBe('VIDEO')
})
test('主题', () => expect(wrapper.get('video').attributes('aria-hidden')).toBe('true'))
test('回退', async () => {
  await video.trigger('error')
  expect(logo.attributes('src')).toBe('/menu-logo-poster.png')
})
`;
const pageSuite = `import { test, expect } from '@playwright/test'
// await expect(brand).toHaveText('Robot Admin')
test('首屏', async () => {
  await expect(brand).toHaveText('Robot Admin')
  await expect(mark).toBeVisible()
  expect(requests.some(path => path.includes('login-logo'))).toBe(false)
  await expect(splash.locator('img, image')).toHaveCount(0)
})
`;

function fixture(): Map<string, string> {
  return new Map([
    [login, loginPage],
    [route, guard],
    [menu, top],
    [layout, bridge],
    [footer, bottom],
    ["src/views/home/index.vue", "<template>Robot Admin</template>"],
  ]);
}

function expectCompiled(file: string, source: string): void {
  const { descriptor, errors } = parse(source, { filename: file });
  expect(errors).toEqual([]);
  const { bindings } = compileScript(descriptor, { id: "test" });
  const result = compileTemplate({
    id: "test",
    filename: file,
    source: descriptor.template!.content,
    compilerOptions: { bindingMetadata: bindings },
  });
  expect(result.errors).toEqual([]);
  expect(result.code).toContain("robotBrand");
}

describe("Robot PC brand adapter", () => {
  it.each(["full", "lite"])("preserves %s login, auth, comments and unrelated strings", (mode) => {
    const files = fixture();
    if (mode === "lite") {
      files.set(login, loginPage.replace('<Spline :paused="captchaVisible" />', ""));
      files.set(route, guard.replace("isPreviewPath(to.path) || ", ""));
    }
    const original = new Map(files);
    const edits = pcBrand(files);
    expect(files).toEqual(original);
    expect([...edits.keys()]).toEqual([login, route, menu, layout, footer]);
    for (const [file, source] of edits) {
      expect(source.match(/import \{ robotBrand \} from '@\/robot-brand'/g)).toHaveLength(1);
      if (file.endsWith(".vue")) expectCompiled(file, source);
    }
    const page = edits.get(login)!;
    expect(page).toContain(':title="robotBrand.title"');
    expect(page).toContain("robotBrand.subtitle || '欢迎回来，登录后开启从容的一天'");
    expect(page).toContain('v-if="robotBrand.logo" #logo');
    expect(page).toContain(':captcha-verifier="verify" @submit="submitLogin"');
    expect(page).toContain('<!-- <C_Login title="Robot Admin" /> -->');
    expect(page).toContain("const audit = 'title=\"Robot Admin\"'");
    expect(page).toContain('<span title="Robot Admin">Robot Admin</span>');
    expect(page.includes("<Spline")).toBe(mode === "full");
    expect(edits.get(route)).toContain("const DEFAULT_TITLE = robotBrand.title");
    expect(edits.get(route)).toContain("// const DEFAULT_TITLE = 'Robot Admin'");
    expect(edits.get(route)).toContain("const audit = 'Robot Admin'");
    expect(edits.get(route)!.includes("isPreviewPath")).toBe(mode === "full");
  });

  it("retains static and animated menu fallbacks, accessibility, layout home and copyright", () => {
    const edits = pcBrand(fixture());
    expect(edits.get(menu)).toContain('v-if="robotBrand.logo || reduceMotion || videoFailed"');
    expect(edits.get(menu)).toContain(':src="robotBrand.logo || logoPoster"');
    expect(edits.get(menu)).toContain('src="/menu-logo.webm" @error="videoFailed = true"');
    expect(edits.get(menu)).toContain('class="sr-only">{{ robotBrand.title }}');
    expect(edits.get(menu)).toContain("robotBrand.subtitle || '机器人管理系统'");
    expect(edits.get(layout)).toContain("robotBrand.logo || (staticLogo.value ?");
    expect(edits.get(layout)).toContain("robotBrand.logo || staticLogo.value ? 'image' : 'video'");
    expect(edits.get(layout)).toContain("getAuthorizedLandingPath(permissionStore.authMenuList)");
    expect(edits.get(layout)).toContain("other: { name: 'Robot Admin' }");
    expect(edits.get(footer)).toContain("robotBrand.copyright || 'Copyright MIT © 2025 by CHENY'");
    expect(edits.get(footer)).toContain("<!-- 底部内容 -->");
  });

  it("accepts absent optional layouts and keeps Windows line endings", () => {
    const files = new Map([
      [login, loginPage.replaceAll("\n", "\r\n")],
      [route, guard],
    ]);
    const edits = pcBrand(files);
    expect(edits.size).toBe(2);
    expect(edits.get(login)).not.toMatch(/(?<!\r)\n/);
  });

  it("keeps reduced motion distinct from video failure and prioritizes the configured logo", () => {
    const files = fixture();
    files.set(menu, staticTop);
    files.set(layout, staticBridge);
    const edits = pcBrand(files);
    const source = edits.get(menu)!;
    expectCompiled(menu, source);
    expect(source).toContain('v-if="robotBrand.logo || reduceMotion || videoFailed"');
    expect(source).toContain(`:src="robotBrand.logo || (reduceMotion ? '/robot-admin.svg' : logoPoster)"`);
    expect(source).toContain("const logoPoster = '/menu-logo-poster.png'");
    expect(source).toContain('src="/menu-logo.webm" @error="videoFailed = true"');
    expect(edits.get(layout)).toContain("robotBrand.logo || (staticLogo.value ? '/robot-admin.svg' : '/menu-logo.webm')");
    expect(edits.get(layout)).toContain("robotBrand.logo || staticLogo.value ? 'image' : 'video'");
  });

  it("keeps the three video cases verbatim and mounts an independent custom menu brand", () => {
    const files = fixture();
    files.set(menuSpec, menuSuite);
    const spec = pcBrand(files).get(menuSpec)!;
    expect(spec).toContain(menuSuite.slice(menuSuite.indexOf("const theme")));
    expect(spec.match(/^test\(/gm)).toHaveLength(4);
    expect(spec).toContain("title: 'Robot Admin', subtitle: '', logo: ''");
    expect(spec).toContain("vi.mock('@/robot-brand', () => ({ robotBrand: brandFixture }))");
    expect(spec).toContain("Object.assign(brandFixture, defaultBrand)");
    expect(spec).toContain("const wrapper = mount(MenuBrand)");
    expect(spec).toContain("expect(wrapper.find('video').exists()).toBe(false)");
    expect(spec).toContain("expect(wrapper.get('.menu-top__title').text()).toBe('协作平台')");
    expect(spec).toContain("expect(wrapper.get('.sr-only').text()).toBe('协作平台')");
    expect(spec).toContain(
      "expect(wrapper.get('img.menu-top__logo').attributes('src')).toBe(brandFixture.logo)",
    );
  });

  it("checks the configured splash title and only the selected logo in Playwright", () => {
    const files = fixture();
    files.set(loadingSpec, pageSuite.replaceAll("\n", "\r\n"));
    const spec = pcBrand(files).get(loadingSpec)!;
    expect(spec).toContain("import brandConfig from '../src/brand.config.json' with { type: 'json' }");
    expect(spec).toContain("// await expect(brand).toHaveText('Robot Admin')");
    expect(spec).toContain("await expect(brand).toHaveText(brandConfig.title)");
    expect(spec).toContain("await expect(mark).toBeVisible()");
    expect(spec).toContain("toHaveCount(brandConfig.logo ? 1 : 0)");
    expect(spec).toContain("expect(href?.endsWith('/' + brandConfig.logo)).toBe(true)");
    expect(spec).not.toMatch(/(?<!\r)\n/);
  });

  it.each([
    [login, undefined],
    [route, undefined],
    [login, loginPage.replace('title="Robot Admin" subtitle', ':title="account" subtitle')],
    [
      login,
      loginPage.replace(
        "<template #password-fields>",
        "<template #logo>Original</template><template #password-fields>",
      ),
    ],
    [login, loginPage.replace("const audit", "const robotBrand = {}\n  const audit")],
    [route, guard.replace("document.title", "account.title")],
    [route, guard.replace("\nconst DEFAULT_TITLE", "\nconst OTHER_TITLE")],
    [menu, top.replace("reduceMotion || videoFailed", "showAvatar")],
    [menu, staticTop.replace("/robot-admin.svg", "/custom.svg")],
    [menu, staticTop.replace(" : logoPoster", " : chooseLogo()")],
    [layout, bridge.replace("staticLogo.value", "getAvatar()")],
    [layout, staticBridge.replace("/robot-admin.svg", "/custom.svg")],
    [layout, staticBridge.replace("/menu-logo.webm", "/tenant-logo.webm")],
    [footer, bottom.replace("Copyright MIT", "Already branded")],
    [menuSpec, menuSuite.replace("await video.trigger('error')", "await retryVideo()")],
    [
      loadingSpec,
      pageSuite.replace("  await expect(brand).toHaveText('Robot Admin')", "  await assertBrand()"),
    ],
  ] as const)("refuses a changed %s without modifying input", (file, source) => {
    const files = fixture();
    if (source == null) files.delete(file);
    else files.set(file, source);
    const original = new Map(files);
    expect(() => pcBrand(files)).toThrow(file);
    expect(files).toEqual(original);
  });
});
