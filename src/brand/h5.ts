const titleFile = "src/views/login/components/LoginTitle/index.vue";
const pageFile = "src/views/login/index.vue";
const headingsFile = "src/views/login/data.ts";
export const h5Files = [titleFile, pageFile, headingsFile] as const;

const brandImport = "import { robotBrand } from '@/robot-brand';";

/** Match one known Robot H5 structure. Return a complete plan or throw before writing. */
export function h5Brand(files: ReadonlyMap<string, string>): Map<string, string> {
  const changes = new Map<string, string>();
  for (const file of h5Files) {
    const original = files.get(file);
    if (!original || original.includes("robotBrand")) throw new Error(`无法识别 H5 登录页结构（${file}）`);
    if (file === pageFile && (!original.includes("<LoginTitle />")
      || !original.includes("import LoginTitle from './components/LoginTitle/index.vue';")
      || !original.includes("import { loginHeadings, appVersion, currentYear } from './data';"))) {
      throw new Error(`无法识别 H5 登录页的标题或数据来源（${file}）`);
    }
    const newline = original.includes("\r\n") ? "\r\n" : "\n";
    let source = original;
    const replaceOnce = (before: string, after: string) => {
      const marker = before.replaceAll("\n", newline);
      if (!source.includes(marker) || source.indexOf(marker) !== source.lastIndexOf(marker)) {
        throw new Error(`H5 登录页结构与预期不符（${file}）`);
      }
      source = source.replace(marker, () => after.replaceAll("\n", newline));
    };

    if (file === headingsFile) {
      replaceOnce(
        "{ title: '欢迎回来', subtitle: '登录你的 Robot 账户，开始新的工作' }",
        "{ title: '欢迎回来', subtitle: '登录你的账户，开始新的工作' }",
      );
    } else {
      const setup = `<script setup lang="ts">
    import './index.scss';`;
      replaceOnce(setup, `${setup}
    ${brandImport}`);
      if (file === titleFile) {
        replaceOnce(
          `<div class="login-title">
        <C_Logo class="login-title__logo" :size="64" />
        <h1 class="login-title__heading">Robot H5</h1>
        <p class="login-title__sub">企业级移动应用框架</p>`,
          `<div class="login-title">
        <img v-if="robotBrand.logo" class="logo login-title__logo" :src="robotBrand.logo" width="64" height="64" alt="" />
        <C_Logo v-else class="login-title__logo" :size="64" />
        <h1 class="login-title__heading">{{ robotBrand.title }}</h1>
        <p class="login-title__sub">{{ robotBrand.subtitle || '企业级移动应用框架' }}</p>`,
        );
      } else {
        replaceOnce(
          `<footer class="login-page__footer">
            <span class="login-page__footer-text">© {{ currentYear }} CHENY · Robot H5 · v{{ appVersion }}</span>`,
          `<footer class="login-page__footer">
            <span class="login-page__footer-text">
                {{ robotBrand.copyright || \`© \${currentYear} CHENY · \${robotBrand.title} · v\${appVersion}\` }}
            </span>`,
        );
      }
    }
    changes.set(file, source);
  }
  return changes;
}
