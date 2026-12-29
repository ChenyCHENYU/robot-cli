import settings from './brand.config.json'

// 只引用 public 目录中的本地图片，部署前缀由 Vite 提供。
export const robotBrand = {
  ...settings,
  logo: settings.logo ? import.meta.env.BASE_URL + settings.logo : '',
}
