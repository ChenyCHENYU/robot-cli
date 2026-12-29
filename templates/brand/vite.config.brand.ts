import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/%/g, '&#37;')

// HTML 在 Vue 之前显示。和登录组件共用同一份本地配置，不额外请求配置文件。
export function robotBrandPlugin(): Plugin {
  let root = ''
  let base = ''
  return {
    name: 'robot-project-brand',
    configResolved(config) {
      root = config.root
      base = config.base
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        if (!html.includes('__ROBOT_BRAND_TITLE__')) return html
        const settings = JSON.parse(readFileSync(resolve(root, 'src/brand.config.json'), 'utf8'))
        if (!['title', 'subtitle', 'logo', 'copyright'].every(key => typeof settings[key] === 'string') || !settings.title.trim())
          throw new Error('请检查 src/brand.config.json 的四个文字字段，title 不能为空。')
        const title = escapeText(settings.title)
        if (settings.logo) {
          const file = settings.logo
          if (!/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(?:svg|png|webp|jpe?g)$/i.test(file)
              || !statSync(resolve(root, 'public', file), { throwIfNoEntry: false })?.isFile())
            throw new Error('请在 public 中放入 Logo，配置相对文件名，例如 brand/logo.svg。')
          const url = escapeText(base + file)
          // PC 仅替换轨道中央的图案，移动端保留原渐变边框。
          if (html.includes('app-loading__mascot')) {
            html = html.replace(/(<g\s+class=["']?app-loading__mascot["']?[^>]*>)[\s\S]*?(<\/g>\s*<\/svg>)/,
              (_, open, close) => open + '<image href="' + url + '" x="55" y="55" width="110" height="110"/>' + close)
          } else {
            html = html.replace(/<svg\b[^>]*\bclass=["']?shell-logo["' \t\r\n>][\s\S]*?<\/svg>/i,
              () => '<svg class="shell-logo" role="img" aria-labelledby="shell-logo-title" viewBox="0 0 100 100">' +
                '<title id="shell-logo-title">__ROBOT_BRAND_TITLE__</title><image href="' + url + '" width="100" height="100"/></svg>')
          }
        }
        return html.replace(/__ROBOT_BRAND_(TITLE|FOOTER)__/g, (_, field) =>
          field === 'TITLE' ? title : escapeText(settings.copyright || 'Powered by Robot'))
      },
    },
  }
}
