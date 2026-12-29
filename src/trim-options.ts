export const TOGGLES = [
  { id: "demo", label: "组件演示与预览", hint: "示例页面及其菜单", lite: true },
  { id: "dashboard", label: "分析仪表盘", hint: "分析与统计页面", lite: true },
  {
    id: "sys-manage",
    label: "系统管理",
    hint: "用户、角色、菜单和权限页面",
    lite: false,
  },
  {
    id: "iframe-about",
    label: "外部页面与关于",
    hint: "内嵌页面、项目介绍",
    lite: true,
  },
  {
    id: "spline-3d",
    label: "登录页 3D 背景",
    hint: "联网加载 Spline 场景",
    lite: true,
  },
  {
    id: "analytics",
    label: "Vercel 访问统计",
    hint: "保留后仍需显式配置才启用",
    lite: true,
  },
] as const;
export const keepOptions = TOGGLES.map(t => t.id).join(", ");
