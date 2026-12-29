import { compileScript, parse } from "@vue/compiler-sfc";
import { describe, expect, it } from "vitest";
import { h5Brand, h5Files } from "../src/brand/h5";

// Robot_H5 main 009b887. Keep the real Vue components and the relevant data.ts
// excerpt here so CI needs neither a sibling checkout nor a remote connection.
const title = `<template>
    <div class="login-title">
        <C_Logo class="login-title__logo" :size="64" />
        <h1 class="login-title__heading">Robot H5</h1>
        <p class="login-title__sub">企业级移动应用框架</p>
    </div>
</template>

<script setup lang="ts">
    import './index.scss';

    defineOptions({ name: 'LoginTitle' });
</script>`;
const page = `<template>
    <div class="login-page">
        <div class="login-page__ambient" aria-hidden="true" />

        <div class="login-page__inner">
            <LoginTitle />
            <div class="login-page__card">
                <div class="login-page__card-header">
                    <h2 class="login-page__card-title">{{ loginHeadings[getLoginState].title }}</h2>
                    <p class="login-page__card-sub">{{ loginHeadings[getLoginState].subtitle }}</p>
                </div>
                <LoginForm />
                <ForgetPasswordForm />
                <RegisterForm />
            </div>
        </div>

        <footer class="login-page__footer">
            <span class="login-page__footer-text">© {{ currentYear }} CHENY · Robot H5 · v{{ appVersion }}</span>
        </footer>
    </div>
</template>

<script setup lang="ts">
    import './index.scss';
    import LoginTitle from './components/LoginTitle/index.vue';
    import LoginForm from './components/LoginForm/index.vue';
    import ForgetPasswordForm from './components/ForgetPasswordForm/index.vue';
    import RegisterForm from './components/RegisterForm/index.vue';
    import { loginHeadings, appVersion, currentYear } from './data';
    import { useLoginState } from './useLogin';

    // eslint-disable-next-line vue/multi-word-component-names -- 与既有 Login 路由保持同名。
    defineOptions({ name: 'Login' });

    const { getLoginState } = useLoginState();
</script>`;
const headings = `export const appVersion = __APP_INFO__.pkg.version;
export const currentYear = new Date().getFullYear();

/** 顺序与 LoginStateEnum 一致。 */
export const loginHeadings = [
    { title: '欢迎回来', subtitle: '登录你的 Robot 账户，开始新的工作' },
    { title: '创建账号', subtitle: '填写账号信息，开启移动工作空间' },
    { title: '找回密码', subtitle: '验证账号信息，重新设置你的密码' },
];`;

const [titleFile, pageFile, headingsFile] = h5Files;
function fixture(): Map<string, string> {
  return new Map([[titleFile, title], [pageFile, page], [headingsFile, headings]]);
}

describe("Robot H5 登录页品牌", () => {
  it("仅调整品牌展示，保留原组件、默认文案、年份和版本", () => {
    const files = fixture();
    files.set("src/router/index.ts", "untouched");
    const plan = h5Brand(files);
    expect([...plan.keys()]).toEqual(h5Files);
    const heading = plan.get(titleFile)!;
    expect(heading).toContain('v-if="robotBrand.logo"');
    expect(heading).toContain(':src="robotBrand.logo"');
    expect(heading).toContain('<C_Logo v-else class="login-title__logo" :size="64" />');
    expect(heading).toContain("{{ robotBrand.title }}");
    expect(heading).toContain("robotBrand.subtitle || '企业级移动应用框架'");
    const login = plan.get(pageFile)!;
    expect(login).toContain("robotBrand.copyright || `© ${currentYear} CHENY · ${robotBrand.title} · v${appVersion}`");
    expect(login).toContain(page.slice(page.indexOf("<LoginTitle />"), page.indexOf("<footer")));
    expect(login).toContain(page.slice(page.indexOf("import LoginTitle")));
    expect(plan.get(headingsFile)).toBe(headings.replace("登录你的 Robot 账户", "登录你的账户"));
    for (const filename of [titleFile, pageFile]) {
      const output = plan.get(filename)!;
      expect(output).toContain("import { robotBrand } from '@/robot-brand';");
      expect(output).not.toContain("Robot H5");
      const { descriptor, errors } = parse(output, { filename });
      expect(errors).toEqual([]);
      expect(() => compileScript(descriptor, { id: "brand-h5", inlineTemplate: true })).not.toThrow();
    }
    expect(files.get(titleFile)).toEqual(title);
    expect(files.get(pageFile)).toEqual(page);
    expect(files.get(headingsFile)).toEqual(headings);
  });

  it("保留 Windows 换行符", () => {
    const files = fixture();
    for (const [key, value] of files) files.set(key, value.replaceAll("\n", "\r\n"));
    for (const value of h5Brand(files).values()) expect(value.replaceAll("\r\n", "")).not.toContain("\n");
  });

  it.each([
    [titleFile, title.replace("Robot H5", "其他标题")],
    [pageFile, page.replace("<LoginTitle />", "<OtherTitle />")],
    [pageFile, page.replace("CHENY", "其他作者")],
    [pageFile, page + page],
    [headingsFile, headings.replace("欢迎回来", "登录")],
  ])("遇到无法精确识别的 %s 时不留下部分修改", (file, content) => {
    const files = fixture();
    files.set(file, content);
    const snapshot = new Map(files);
    expect(() => h5Brand(files)).toThrow("H5 登录页");
    expect(files).toEqual(snapshot);
  });

  it("拒绝缺失文件或重复接入", () => {
    const files = fixture();
    expect(() => h5Brand(h5Brand(files))).toThrow("H5 登录页");
    files.delete(headingsFile);
    expect(() => h5Brand(files)).toThrow(headingsFile);
  });
});
