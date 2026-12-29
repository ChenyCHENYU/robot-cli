<p align="center">
  <img src="https://raw.githubusercontent.com/ChenyCHENYU/robot-cli/v3.4.0/docs/assets/robot-admin.svg" alt="Robot" width="76" height="76">
</p>

<h1 align="center">Robot CLI</h1>

<p align="center">创建 Robot Admin 管理后台和 Robot H5 移动应用。先预览方案，再生成项目，随时回看启动指引。</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@agile-team/robot-cli"><img alt="npm 版本" src="https://img.shields.io/npm/v/@agile-team/robot-cli?color=4767db"></a>
  <a href="https://github.com/ChenyCHENYU/robot-cli/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/ChenyCHENYU/robot-cli/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/ChenyCHENYU/robot-cli/actions/workflows/template-smoke.yml"><img alt="模板验收" src="https://github.com/ChenyCHENYU/robot-cli/actions/workflows/template-smoke.yml/badge.svg"></a>
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> · <a href="#选择模板">选择模板</a> · <a href="#第一次启动">第一次启动</a> · <a href="#调整品牌">调整品牌</a> · <a href="#常用命令">常用命令</a> · <a href="#排查问题">排查问题</a>
</p>

## 快速开始

建议使用 **Node.js 24**。先走一遍向导，预览不会下载模板、安装项目依赖或创建项目目录。

```bash
npx @agile-team/robot-cli@latest create --dry-run
```

确认后移除 `--dry-run` 即可创建。经常使用时可以全局安装，以下示例使用 `robot` 命令。

```bash
npm install -g @agile-team/robot-cli@latest
robot create
```

使用 Bun 可运行 `bunx @agile-team/robot-cli@latest create`。`@latest` 选择 npm 已发布的 CLI。模板直接从公开 Git 仓库或本机缓存获取，维护模板无需另发 npm 包。已有缓存时先核对远端提交。复用指定版本可用 [`--ref`](#模板版本与缓存)。体验仓库中尚未发布的改动请用[本地构建](#本地开发与验收)。

<p align="center"><img src="https://raw.githubusercontent.com/ChenyCHENYU/robot-cli/v3.4.0/docs/assets/create.png" width="760" alt="创建向导第一步。黄色光标停在 PC 管理后台，下方显示所用技术和可用按键"></p>

**怎么操作**　`↑` `↓` 移动焦点，`空格` 勾选或取消多选项，`回车` 确认或接受默认值，`Ctrl+C` 取消。黄色 `›` 指向当前选项，`[x]` 表示已勾选，`✓` 表示已完成。可用 `robot --no-color create` 或设置 `NO_COLOR=1` 关闭颜色。

## 选择模板

| 你要做什么 | 创建命令 | 模板运行要求 |
| --- | --- | --- |
| PC 管理后台，保留系统管理 | `robot create my-admin -t robot-admin` | Node ≥22.18.0，Bun ≥1.4.2 |
| 移动浏览器或企业 WebView | `robot create my-mobile -t robot-h5` | Node `^22.13.0` 或 `^24.0.0`，pnpm `11.8.0` |
| 体验多包或微前端架构 | `robot create --advanced` | 按所选分支的说明配置 |

CLI 本身支持 Node 20.12 及以上的 20.x，或 Node 22 及以上。创建时还会读取下载模板的 `package.json` 或 manifest。Node 不兼容时会在写入项目前停止。缺少合适的包管理器时先保留项目文件，补齐工具后再安装依赖。

### PC 管理后台

`robot-admin` 使用 [Robot_Admin 主分支](https://github.com/ChenyCHENYU/Robot_Admin)。项目目录用于包名，产品名称用于应用标题。确认前可以核对预设、目标目录、包管理器、Git 和模板来源。

| 预设 | 适合的情况 | 会得到什么 |
| --- | --- | --- |
| `lite` | 准备开始业务开发 | 保留认证、布局、系统管理、国际化、共享工具和行业样例。移除组件演示、预览、分析仪表盘、外部页面与关于、登录页 3D 和 Vercel 统计 |
| `full` | 浏览全部功能、参考示例 | 完整保留模板 |
| `custom` | 自己决定保留哪些功能 | 逐项选择，允许全部取消。共享功能和行业样例仍保留 |

```bash
robot create portal-admin -t robot-admin --preset custom
```

<p align="center"><img src="https://raw.githubusercontent.com/ChenyCHENYU/robot-cli/v3.4.0/docs/assets/custom.png" width="760" alt="PC 多选界面。组件演示与系统管理已经勾选，当前焦点位于尚未勾选的分析仪表盘"></p>

精简时同步处理相关菜单、路由、登录页依赖和受影响的组件测试。遇到无法安全识别的模板结构会停止。先用 `--preset full` 保留完整项目，排查时请附上模板提交号。

**复用一组选择**　交互创建后，在 `robot info` 或 `ROBOT_PROJECT.md` 找到“复用选择”，换个目录名即可重用。也可以直接指定要保留的可选项。选择随项目记录，不改变下次向导的默认值。

```bash
robot create team-admin --yes --keep dashboard,sys-manage
robot create minimal-admin --yes --keep none --dry-run
```

<details>
<summary>查看 PC 可选项名称</summary>

| 标识 | 保留内容 |
| --- | --- |
| `demo` | 组件演示与预览 |
| `dashboard` | 分析仪表盘 |
| `sys-manage` | 系统管理 |
| `iframe-about` | 外部页面与关于 |
| `spline-3d` | 登录页 3D 背景，需要联网加载场景 |
| `analytics` | Vercel 访问统计，保留后仍需显式配置 |

`none` 表示不保留上述六项。认证、布局、共享能力和行业样例仍会保留。仅限 `robot-admin` 主分支，不能和 `--preset lite` 或 `--preset full` 混用。

</details>

### 移动 H5 · Beta

[Robot_H5](https://github.com/ChenyCHENYU/Robot_H5) 使用自己的初始化脚本和 pnpm。开发默认使用本地演示，正式集成需要核对 wl-mbase 宿主授权。H5 不使用 PC 的精简规则。

```bash
robot create mobile-demo -t robot-h5 --title "现场作业" --yes --no-git --skip-install
```

<p align="center"><img src="https://raw.githubusercontent.com/ChenyCHENYU/robot-cli/v3.4.0/docs/assets/finish.png" width="760" alt="H5 创建完成页。显示模板真实提交、跳过 Git 和安装的状态，以及 pnpm 启动命令和首次验证事项"></p>

**部署方式可选**　默认沿用模板的部署预设。独立应用使用自己的登录服务，宿主集成由 wl-mbase 提供身份。本地 `pnpm run dev` 仍使用模板的演示模式。

```bash
robot create mobile-web -t robot-h5 --h5-deploy standalone --yes
robot create mobile-host -t robot-h5 --h5-deploy integrated --yes
```

`--h5-deploy` 仅设置 `build/app-profiles.json` 中的 `defaultDeployment`，不会更换接口地址、代理、部署路径或权限配置。上线前请在 `build/environments.json` 确认目标环境可用。模板构建命令显式指定的预设优先。

H5 支持 `--no-standards` 时，由模板自身关闭 Git 提交工具，保留 ESLint、类型检查、依赖、锁文件和 hooks 源文件。`--no-git` 单独控制是否初始化仓库。旧模板没有声明此能力时会提示移除该选项。

<details>
<summary>更多架构与自定义仓库</summary>

| 模板 | 所在分支 | 创建后先确认 |
| --- | --- | --- |
| `robot-monorepo` | `Robot_Admin/monorepo` | 工作区目录和启动顺序 |
| `robot-micro-app` | `Robot_Admin/micro-app` | 主子应用的端口与资源入口 |
| `robot-module-federation` | `Robot_Admin/module-federation` | 远端模块地址和共享依赖 |

```bash
robot create workspace -t robot-monorepo
robot create my-app --from https://github.com/org/repo --skip-install
```

自定义仓库使用 `main` 分支，根目录需提供 `package.json`。`--from` 与 `-t` 互斥。请使用不含凭据、查询参数或片段的仓库地址，通过系统 Git 凭据或 SSH 认证。核对依赖和安装脚本后再安装。CLI 不会为自定义仓库运行 Robot H5 的专用初始化器。

</details>

## 第一次启动

**按完成页的命令操作。** 默认尝试初始化 Git `main` 并安装依赖。已安装时直接运行启动命令。先生成文件或安装失败时，在项目目录执行一次对应的 `install`。

| 项目 | 安装与启动 | 第一次看哪里 |
| --- | --- | --- |
| PC | `bun install` → `bun run dev` | 在 `envs/.env` 核对端口，用测试账号检查登录、菜单和刷新后的权限 |
| H5 | `pnpm install` → `pnpm run dev` | 打开 Vite 打印的完整地址，保留路径前缀，检查 Mock 登录、首页和移动导航 |

### 调整品牌

项目目录决定包名。标准 PC、H5 项目在产品名称处直接回车或使用 `--yes` 时，分别沿用 **Robot Admin** 和 **Robot H5**。需要改名时填写产品名称或传 `--title`。

当完成页显示“品牌配置”时，修改生成项目的 `src/brand.config.json` 即可。以下是 PC 默认配置，H5 默认标题为 `Robot H5`。

```json
{
  "title": "Robot Admin",
  "subtitle": "",
  "logo": "",
  "copyright": ""
}
```

- **换标识**　把图片放在 `public/brand/logo.svg`，将 `logo` 填为 `brand/logo.svg`。支持本地 SVG、PNG、JPG、JPEG、WebP，部署前缀由 Vite 补齐。留空沿用原图和动画。
- **看效果**　保留四个字段，标题必填，其他字段留空沿用原文案。修改后重启开发服务或重新构建。检查加载页、登录页，PC 再看菜单、页脚和浏览器标题。H5 页面标题仍由路由或宿主管理。
- **保留模板**　`--no-brand` 跳过品牌接入，项目本身的标题初始化照常执行。遇到未识别的页面结构会提示并保留原视图。自定义仓库、进阶架构和存量项目不会自动改造。

### 联调与回看

**PC 联调**　在 `envs/.env.development.local` 按项目配置 `VITE_AUTH_MODE`、`VITE_DATA_MODE` 和 `VITE_API_BASE`，修改后重启。开发模式下 `.env.development` 中的同名值会覆盖 `.env.local`。勿用真实密码测试 Mock 登录。

**H5 联调**　在 `project.config.json` 核对应用标识，在 `build/app-profiles.json` 核对开发与部署预设，在 `build/environments.json` 检查接口、代理和部署路径。标准构建根据分支选择环境。跳过 Git 时先确认目标分支和构建环境，集成登录还要在真实宿主验证。

```bash
robot info --start          # 在项目目录内回看启动命令和首次验证
robot info                  # 同时显示联调配置与检查命令
robot info ./mobile-demo    # 从上级目录查看指定项目
```

`info` 读取本地创建记录和当前项目清单，不执行项目脚本。它只推荐实际存在的启动和检查命令。模板自己的 README 会保留，另有两份交接文件。

- `ROBOT_PROJECT.md` 保存创建时的启动、配置和检查说明。
- `.robot-cli/project.json` 记录模板、分支、包版本、提交、缓存来源与创建时间。归档无法确认提交时会标为未提供。H5 自带的 `.jhlc/project.json` 也会保留。

## 常用命令

```bash
robot                           # 交互式工具菜单
robot list                      # 已开放的模板
robot list --recommended        # 默认推荐入口
robot list --all                # 同时查看规划中的模板
robot search vant               # 按技术、用途或名称搜索
robot doctor -t robot-admin     # 检查 PC 所需工具和下载连接
robot doctor -t robot-h5        # 检查 H5 所需工具和下载连接
robot doctor --project           # 只读诊断当前项目
robot doctor --project ./my-app  # 检查指定目录，无需联网
robot create --help             # 全部创建选项
```

自动化环境和重定向输入使用 `--yes` 并提供目录。默认创建 PC 精简版。使用 `--yes --preset custom` 时需提供 `--keep`，也可以直接用 `--yes --keep`。

```bash
robot create portal-admin --yes --title "业务平台" --dry-run
robot create portal-admin --yes --title "业务平台" --skip-install
robot create reference-app --yes --preset full --no-cache
```

| 选项 | 作用 |
| --- | --- |
| `-t, --template` · `--preset` | 选择模板和 PC 用途预设 |
| `--title` · `--description` · `--author` | 分别设置应用标题、项目描述与作者 |
| `--keep` | PC 自定义保留项，逗号分隔，全部取消用 `none` |
| `--no-brand` | 不添加统一品牌配置，保留模板的展示逻辑 |
| `--package-manager` | 可选 Bun、pnpm、npm 或 Yarn，受目标模板约束 |
| `--skip-install` · `--no-git` | 分别跳过安装和 Git 初始化 |
| `--dry-run` | 只预览方案，提示已有目录冲突。远端模板要求在实际下载后确认 |
| `--no-cache` | 强制重新下载，本次不读写缓存 |
| `--ref` | Git 标签名或完整 40 位提交号 |
| `--h5-deploy` | H5 默认部署预设，可选 `standalone`、`integrated` |
| `--no-standards` | H5 不启用模板可选的 Git 提交工具 |

## 模板版本与缓存

| 场景 | CLI 会怎么做 |
| --- | --- |
| 首次创建 | 优先从 Git 主仓库拉取，记录实际提交号 |
| 再次创建 | 先核对分支最新提交。提交未变则复用，有更新就重新下载 |
| 已确认上游更新，下载却失败 | 停止创建，避免生成已知过期的项目 |
| 无法核对远端 | 近期主仓库缓存可带提示复用。超过 24 小时先重试下载，全部失败再提示回退。镜像或归档无法核实提交时会标明 |
| 指定版本 | 只接受指定的 Git 标签或提交。失败时停止，不切换分支或镜像 |

在已有项目里运行 `robot info`，复制“固定模板”提示中的完整提交号。例如，下方命令使用一份已验收的 PC 模板快照。

```bash
robot create replay-admin -t robot-admin --ref e0c53fdfaf2de5900ed7eb99b29a6557f263cdfa --yes
```

标签会重新从原仓库读取。需要重复生成同一快照时，优先使用完整提交号，可命中之前按提交保存的缓存。模板版本与 CLI 版本、项目依赖版本分别管理。`--no-cache` 绕过缓存，`robot doctor --clear-cache` 清理本机所有模板缓存。

## 排查问题

先在生成项目内执行 `robot doctor --project`。它只读本地文件，检查创建记录、运行要求、包管理器、锁文件、安装痕迹、启动脚本和品牌配置。它不会联网、运行脚本或逐项校验依赖。发现阻断问题返回退出码 1，仅有提醒返回 0。

| 现象 | 建议操作 |
| --- | --- |
| 目录已经存在 | `--yes` 不覆盖。交互创建需要再次确认，生成失败时尝试恢复原目录。成功后保留同级隐藏备份并打印路径，确认后再自行清理 |
| 依赖安装失败 | 已生成的文件会保留，命令返回失败状态。按完成页进入项目重试安装，替换旧目录时留意备份路径 |
| 下载失败，但 npm 正常 | `robot doctor -t robot-admin` 或 `robot doctor -t robot-h5` 分开检查仓库与 npm。`--skip-install` 只跳过项目依赖安装 |
| 模板看上去偏旧 | 检查创建记录中的提交和来源。用 `--no-cache` 重试，留意是否用了滞后的镜像 |
| 找不到创建记录 | 确认当前路径包含 `.robot-cli/project.json`。缺少记录的旧项目请查看模板 README 和 `package.json` |
| PC 能登录却没有菜单 | 核对当前公司、账号角色、菜单授权和权限接口响应 |
| H5 首页能打开，刷新后 404 | 核对部署路径和服务器回退到 `index.html` 的配置 |

**模板来源**　优先用 Git 克隆主仓库，配置了镜像的模板可回退到 Gitee。Git 下载失败后尝试 HTTP ZIP，优先 GitHub 归档。镜像可能落后，包版本相同也要核对提交号。

<details>
<summary>模板维护者 · 可选的能力声明</summary>

默认根据注册信息和 `package.json` 中的脚本生成指引，使用者无需配置。模板有不同的启动或检查命令时，可在根目录 `template.manifest.json` 中补充 `robotCli`。以下是 PC 示例，请保留已有字段。

```json
{
  "schemaVersion": 1,
  "robotCli": {
    "version": 1,
    "platform": "pc",
    "brand": true,
    "startScript": "dev",
    "checkScripts": ["typecheck", "build"]
  }
}
```

- `platform` 对应已注册的 `pc`、`h5`、`advanced` 或 `custom`，不能用声明切换平台。`brand: false` 可关闭品牌接入，`true` 也仅对已适配的标准模板生效。
- 仅列出当前项目实际存在的脚本名。`robot info` 每次重新读取，不执行声明中的命令。版本、平台或字段不兼容时会提示，跳过品牌接入并按已有脚本给出指引。
- H5 原有的初始化清单、运行环境和脚本校验仍然生效。只需按需添加上述扩展字段，不要用 PC 示例覆盖 H5 清单。

</details>

## 本地开发与验收

```bash
bun install --frozen-lockfile
bun run build
node bin/robot.js create --dry-run
bun run check
bun run smoke:terminal
bun run test:package
```

终端回归在 macOS 或 Linux 使用 Python 3 发送真实按键。安装包测试会在独立目录安装生产依赖，检查 Node 和 Bun 入口、README 资源、预览与启动指引。

```bash
# 需要联网下载模板与安装依赖
bun run smoke:robot-admin -- --preset all     # full、lite、custom
bun run smoke:robot-admin -- --preset custom  # 仅仪表盘和系统管理组合
bun run smoke:robot-h5
```

模板注册见 [templates.config.ts](https://github.com/ChenyCHENYU/robot-cli/blob/main/src/config/templates.config.ts)。CI 覆盖 Node 20、22、24。模板安装和构建验收与真实业务接口、宿主和真机验证分开进行。

<details>
<summary>维护者发布检查</summary>

同步更新版本、README 图片链接中的版本标签、终端截图和 [CHANGELOG](https://github.com/ChenyCHENYU/robot-cli/blob/main/CHANGELOG.md) 后，重新执行上面的检查。用 `bun run release:dry-run` 核对发布文件，确认 README、截图、入口和构建产物齐全。维护者按现有流程使用 Bun 登录 npm 后运行 `bun run release:publish`，再同步对应版本的 Git 标签。

</details>

[GitHub](https://github.com/ChenyCHENYU/robot-cli) · [更新日志](https://github.com/ChenyCHENYU/robot-cli/blob/main/CHANGELOG.md) · [路线图](https://github.com/ChenyCHENYU/robot-cli/blob/main/ROADMAP.md) · MIT
