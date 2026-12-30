# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [3.4.2] - 2026-12-30

- GitHub 的 Git 连接异常时，先尝试主仓库的归档下载，再尝试备用镜像。避免主仓库仍可用时误取缺少品牌配置的旧镜像。
- GitHub 分支克隆连续 15 秒无进度时尝试主仓库归档，有传输进展时持续刷新等待时间。
- 优先从 GitHub 归档读取可用的提交号。如果已获知主分支最新提交，只接受匹配的版本。保留固定版本和离线缓存行为。

## [3.4.1] - 2026-12-30

- PC 和 H5 标准模板可通过 `brandMode: "native-v1"` 声明原生品牌能力。创建时只更新标题，保留模板的 Logo、副标题、版权和扩展设置。
- 兼容旧版 PC 的静态 Logo 与动画两种布局。无法确认品牌入口时保持原样，`robot doctor --project` 会提示创建时的处理结果。
- 刷新首次创建、功能选择与启动指引的真实终端截图。

## [3.4.0] - 2026-12-30

- 有缓存时先核对远端分支提交。支持 `--ref` 固定标签或完整提交号，区分已核对、离线复用、备用来源和固定版本。
- 新增 `robot doctor --project [path]`，只读检查项目配置、依赖安装状态、脚本、锁文件和品牌资源。交互替换已有项目时始终保留原目录备份。
- H5 可选 `--h5-deploy standalone|integrated`，不改变开发演示模式。支持按模板声明用 `--no-standards` 关闭 Git 提交工具。
- 增加 PC 自定义组合的定时与手动构建验收。两端生产构建检查品牌配置二次修改后的标题和加载页。

- 标准 PC、H5 分别保留 Robot Admin、Robot H5 产品名。新项目可通过 `src/brand.config.json` 统一加载页和登录页的展示，支持 `--no-brand`。
- 新增 PC `--keep`，可从 `robot info` 或项目指引复用功能选择。支持模板清单的可选 `robotCli` 声明，启动和检查建议只展示实际脚本。

- 重做终端向导，区分步骤、焦点、勾选和完成状态，支持窄屏和无色模式。指定自定义预设时直接选择功能，已跳过安装时隐藏重复选项。
- 新增 `robot info [path] --start`，与创建完成页和项目说明共用实际启动脚本与配置提示。README 补充真实终端截图。
- 适配 Robot Admin 新版登录页、预览路由、运行时插件和组件测试，修复默认精简创建失败。模板验收支持 `typecheck` 和旧版 `type-build`。
- 主仓库优先于镜像，区分模板下载与依赖源诊断。预览提示目录冲突，阻止自定义仓库凭据写入创建记录。

## [3.3.0] - 2026-11-12

### Added

- 创建流程统一为选择项目与用途、产品与初始化设置、核对并创建三步；默认提供 PC 与 H5，保留更多架构入口
- 增加 `--yes`、`--preset`、`--title`、`--description`、`--author`、`--package-manager`、`--no-git`、`--advanced`，支持明确的非交互创建与预览
- 生成 `ROBOT_PROJECT.md` 与 `.robot-cli/project.json`，记录模板来源、分支、包版本、预设、运行要求和缓存来源，提供实际模板的接入与检查指引
- 增加命令回归、运行契约变化、下载超时与取消、缓存刷新及裁剪结构变化等测试
- 增加 PC Full/Lite 与 H5 的独立安装构建冒烟、真实终端回归和 npm 安装包的生产依赖验收

### Changed

- 精简模板选择层级；默认列表与搜索只展示可用模板，规划项需显式 `--all`，移除按使用频率推荐的表述
- PC Lite 保留国际化、共享工具、核心业务框架及行业样例，只裁剪可安全移除的演示页面与展示功能；Custom 使用可取消全部选项的多选交互
- 裁剪按语法结构同步入口与菜单，检查剩余引用后再移除依赖；未知结构停止并给出可恢复的选择
- PC main 显式声明 Node.js ≥22.18.0、Bun ≥1.4.2；下载后根据 manifest 或 `package.json` 复验实际运行要求，缺少合适包管理器时保留文件与安装指引
- 模板缓存改为 24 小时有效，过期后先联网刷新，下载失败可提示使用旧缓存；创建记录包含下载来源与缓存时间
- 完成页分别报告 Git 提交与依赖安装结果，并提示正式接口、宿主与部署尚需验证；保留模板 README，新增独立启动指引
- README 和路线图按当前行为重写，区分已实现能力、生成产物验收和后续方向；本轮没有注册 UniApp 或改造 H5 企业集成环境

### Fixed

- H5 Node 契约按实际版本兼容性检查，不再因 CLI 与 manifest 的范围字符串不同而阻断创建；最终安装要求尊重下载后的模板声明
- HTTP body、ZIP 内容、解压或项目根目录验证失败时继续切换下载源，兼容 GitHub API 使用 commit hash 的 ZIP 根目录
- Git 克隆与 HTTP 下载增加有界超时、取消与临时数据清理，保留 Git 错误详情；移除不存在的 `robot cache clear` 指引
- 非交互模式缺少参数、未知模板或冲突选项立即报错；`--yes` 不覆盖已有目录，Git 初始化明确使用 main 分支
- 项目标题与描述分开维护；PC 更新应用标题，H5 将标题传给模板初始化器
- 启动与检查指引只使用实际存在的脚本，Git 下载记录真实 commit；覆盖安装失败保留新项目和旧目录备份
- 包管理器探测不受 CLI 自身包配置影响，Bun 执行时按真实 Node 二进制校验版本；CLI 最低环境校正为 Node 20.12+（20.x）或 22+
- 防止目录并发创建被合并或误删，校验复制时的符号链接边界，初始化器取消时终止其子进程

## [3.2.0] - 2026-07-16

### Added

- Robot H5 企业移动端模板以 Beta 状态接入，覆盖企业 H5、微信/钉钉浏览器与 App WebView 场景
- 增加模板 manifest 身份校验、Node.js/包管理器版本约束、无 shell 初始化器和每周真实构建冒烟

### Changed

- 移除 Robot uni-app 模板，仅保留质量可控的 Robot H5 移动端路线
- 模板可声明自己的启动脚本和强制包管理器；Robot H5 固定使用 pnpm 11.8

## [3.1.4] - 2026-07-13

### Fixed

- 修复同一仓库不同分支共用缓存 key、缓存写入竞态和缓存目录被误删的问题
- 覆盖已有项目时先备份，创建失败自动恢复原目录
- `--skip-install` 现在真正跳过安装询问，安装或 Git 初始化结果会准确展示
- 拒绝 Windows 保留项目名及尾随点，输入名称在使用前统一去除首尾空白
- 即将上线的模板不再展示可执行创建命令，也无法通过 `--template` 绕过限制

### Changed

- npm 包改由维护者使用 Bun 在本地发布，GitHub Actions 只负责提交与 PR 的 CI 检查
- GitHub Actions 升级到 Node 24 runtime，CI 增加 Node.js 24 兼容性验证
- Bun 作为唯一权威锁文件；`prepublishOnly` 自动执行质量检查，`prepack` 自动构建发布所需的 `dist`
- GitHub Actions 不再持有 npm Token，也不参与 npm 或 GitHub Release 发版
- 增加 Dependabot，每周检查 Bun 依赖和 GitHub Actions 更新
- create、doctor 和更新检查改为按需加载并启用 ESM code splitting，CLI 启动基准缩短约 28%

## [3.1.3] - 2026-03-30

### Changed

- **自定义配置改为交互式切换列表** — 基于 `select` 实现可视化框选：一次看到全部模块及 ✔保留/✘移除 状态，回车切换某项，最后选「确认」完成。按分类分组，兼容所有终端

## [3.1.2] - 2026-03-30

### Fixed

- **自定义配置选择彻底修复** — 将 Custom 模式从 `groupMultiselect` 改为逐项 `confirm`（Y/N 确认），彻底解决 Windows 终端下 multiselect 无法交互的兼容性问题，按分类显示类目标题

## [3.1.1] - 2026-03-30

### Fixed

- **自定义配置选择交互修复** — 将 Custom 模式的 `multiselect` 替换为 `groupMultiselect`，按页面模块/功能模块/可选包分组显示，修复部分终端下无法交互选择的问题

## [3.1.0] - 2026-03-30

### Added

- **模板配置系统** — Robot Admin 完整版支持 Full / Lite / Custom 三档配置模式
  - **Full（完整版）**：保留全部 74 个页面和功能，等同于直接 clone 主分支
  - **Lite（精简版）⭐**：移除 56 个演示页面 + 仪表盘 + i18n + 统计 + 可选包 + 3D 背景等，保留核心业务框架 + 系统管理
  - **Custom（自定义）**：用户逐项选择要保留的页面模块（4 项）、功能模块（3 项）、@robot-admin 可选包（4 项）
- **11 个可裁剪模块**：演示页面、仪表盘、系统管理、外部页面、国际化、登录 3D、Vercel Analytics、directives、file-utils、form-validate、git-standards
- **零使用依赖自动清理**：无论选择何种模式，vue-command-palette 和 motion-v 始终被清理
- **裁剪引擎**：自动处理目录/文件删除、package.json 依赖移除、dynamicRouter.json 路由裁剪、源码修改（main.ts / plugins / vite.config 等）
- **19 个新增单元测试**：覆盖所有裁剪组、模板识别、模式选择、容错处理

### Changed

- 确认面板新增「模板配置」行，显示当前裁剪模式摘要
- Dry-run 模式新增裁剪步骤预览
- 单元测试总数从 33 增至 52
- 更新 README 为中英文双语（默认中文）
- 更新 ROADMAP，v3.1 标记为已上线

## [3.0.6] - 2026-03-29

### Fixed

- **修复推荐模板引用不存在的仓库** — 移除 `robot-nest`、`robot-react`，替换为已上线的 `robot-uniapp`
- **项目统计美化** — 从丑陋的逐行列表改为紧凑的两行面板（文件/目录/大小 + 文件类型分布）

### Changed

- **全面重写 README** — 聚焦已上线能力，移除未上线模板列表，精简到关键信息
- **重写 ROADMAP** — 聚焦后置配置系统方案（含 `robot.config.json` 规范）和模板上线计划，去掉空洞的对比分析

## [3.0.4] - 2026-03-29

### Changed (Breaking)

- **彻底重写下载策略 — `git clone --depth=1` 作为主方案**
  - 根本原因分析：HTTP ZIP 下载受到国内网络封锁、Gitee 登录拦截、Content-Type 不一致等各种干扰，是错误的技术路线
  - `git clone --depth=1` 是 create-vue / create-vite / degit / giget 等所有主流 CLI 的底层实现
  - 自动继承用户系统级 git 代理配置 (`http.proxy` / `https.proxy`)，无需 CLI 工具自己处理网络问题
  - 实时显示 git 进度条（解析 git stderr 百分比输出）
  - 无超时问题：git 自己管理连接，有数据在流就不断
  - 无 ZIP 解析问题：直接输出目录结构

- **优先顺序**：Gitee git clone（国内快）→ GitHub git clone → HTTP ZIP 兜底（仅当系统无 git 时）

- **缓存前置**：启动时先检查缓存，命中则直接用，不发起任何网络请求

## [3.0.3] - 2026-03-29

### Fixed

- **根治下载超时的真正根因** — `AbortSignal.timeout(ms)` 是总时限（含 body 流式下载），大文件（10-20MB）在国内网络 30 秒内根本下不完，必然中断
  - 改用 `AbortController` + 手动 `clearTimeout`：只对"连接建立/收到响应头"计时（30s），一旦连接成功立即取消计时器，body 流式下载不再受任何时间限制
  - 与 v1.x 的 `node-fetch` `timeout` 行为完全一致（活跃超时，而非总时限）

## [3.0.2] - 2026-03-29

### Fixed

- **根治 ZIP 下载内容校验问题** — 新增两层防护:
  1. `Content-Type` 检测: 若服务器返回 `text/html`（登录页/CAPTCHA/跳转页）立即报错，`tryDownload` 自动切换到下一个源（codeload CDN → GitHub API → github.com）
  2. ZIP 魔术字节校验 (`PK 50 4B`): 写入磁盘前检查 buffer 头部，若不是合法 ZIP 抛出含内容预览的可读错误，而非让 `extract-zip` 报 `end of central directory record signature not found`

## [3.0.1] - 2026-03-28

### Fixed

- **下载策略全面重写** — 参考 giget (unjs/giget, 306k+ 项目使用) 的下载方式:
  - Gitee 备用源提升为首选 (国内用户最快)
  - 使用 `codeload.github.com` 直连 CDN 替代 `github.com/archive/` (跳过 302 重定向)
  - 使用 `api.github.com` REST API 作为二级备选 (与 giget 一致)
  - `github.com` 原始链接降为最后兜底
- **移除不稳定第三方镜像** — 移除 `hub.gitmirror.com` 和 `ghproxy.net` (不可控第三方代理)
- **超时优化** — 快速源 (Gitee/codeload) 30s, 慢速源 (API/github.com) 60s, 不再需要 120s
- **重试缩减** — 每源 2 次重试 (原 3 次), 退避时间 1s/2s (原 2s/4s), 快速失败切换下一源
- **错误信息增强** — 失败时列出每个源的具体错误原因

## [3.0.0] - 2026-03-28

### ⚠️ BREAKING CHANGES

- 交互界面从 `inquirer` 全面迁移至 `@clack/prompts`，视觉体验完全不同
- 移除 `inquirer` 和 `@types/inquirer` 依赖

### Added

- **@clack/prompts 现代化 UI**：使用 `p.select`、`p.text`、`p.confirm`、`p.note`、`p.intro`/`p.outro` 等，交互体验对齐 create-vue
- **Banner 框框展示**：双线框 `╔══╗` 样式包裹 ROBOT CLI 标题，信息分区更清晰
- **下载进度条**：基于 `content-length` 的流式进度条 `[████████░░░░] 40% 1.0MB/2.6MB`
- **Gitee 备用源**：模板配置新增 `giteeUrl` 字段，GitHub 不可达时自动切换 Gitee 下载
  - robot-admin / monorepo / micro-app / module-federation → `gitee.com/ycyplus163/Robot_Admin`
  - robot-uniapp → `gitee.com/ycyplus163/Robot_uniApp`
- **取消操作支持**：所有交互步骤支持 Ctrl+C 优雅退出 (`p.isCancel`)

### Changed

- 主菜单、模板选择、项目配置、确认创建等全部替换为 @clack/prompts 组件
- 项目创建完成信息使用 `p.note` 卡片式展示
- 分类浏览流程简化：自动跳过只有单一选项的层级
- 项目配置不再需要最后的"确认配置"步骤（逐项确认更自然）
- 构建产物从 ~63KB 减小至 ~59KB

### Removed

- `inquirer` 依赖及其 `@types/inquirer` 类型定义
- `getVersionLabel()` 辅助函数（改为内联 `VERSION_LABELS` 查找）

## [2.3.0] - 2026-03-28

### Fixed (Root-Cause)

- **下载超时**：超时时间从 15s → 120s（主站）/ 60s（镜像），适配中国网络环境
- **下载无重试**：新增 `fetchWithRetry()`，每个源最多重试 3 次，指数退避（2s→4s）
- **镜像失效**：从 1 个已失效的 `ghproxy.com` → 3 个源（`github.com` + `gitmirror` + `ghproxy.net`）
- **双重报错**：下载失败后内外两层 catch 都打印错误 → 内层 return 终止，只输出一次
- **Windows emoji 乱码**：全面移除所有源文件中的 emoji，分类名 / spinner.text / doctor 输出全部改为纯文本 + chalk 着色

### Changed

- Banner 从 `gradient-string` 多行 Unicode 框线 → `chalk.bold.cyan` 极简纯文本（参考 create-vue）
- 移除 `gradient-string` 依赖（减小包体积）
- doctor 诊断图标从 emoji → ASCII `[OK]` / `[!!]` / `[NO]`
- package.json description 移除 emoji 前缀

## [2.2.0] - 2026-03-28

### ⚠️ BREAKING CHANGES

- 完全迁移至 TypeScript，输出从 `lib/` 变更为 `dist/`
- CLI 入口变更为 `bin/robot.js`
- 最低要求 Node.js >= 20

### Added

- **TypeScript 重写**：全量迁移至 TypeScript 5.7+，严格模式，完整类型覆盖
- **tsup 构建**：使用 tsup 8 构建，单文件 ESM 输出，目标 Node 20+
- **Vitest 测试**：使用 Vitest 3 单元测试（验证名称校验、模板搜索、下载 URL 构建等）
- **GitHub Actions CI**：PR 自动运行 lint + typecheck + build + test（Node 20/22 矩阵）
- **GitHub Actions Release**：tag 推送自动发布 npm + 创建 GitHub Release
- **离线缓存**：首次下载的模板缓存至 `~/.robot-cli/cache/`，网络异常时自动回退到缓存
- **`robot doctor` 命令**：诊断 Node.js、Git、包管理器、网络连接、缓存状态
- **`robot doctor --clear-cache`**：清理模板缓存
- **`robot create --from <url>`**：从自定义 Git 仓库 / zip URL 创建项目
- **`robot create --no-cache`**：跳过缓存，强制下载最新模板
- **远程模板注册表**：支持从远程 JSON 加载额外模板，与内置模板合并
- **`getCategoryForTemplate()`**：根据模板 key 查找所属分类
- **`getCacheStats()` / `clearCache()`**：缓存管理 API

### Changed

- 项目结构迁移：`lib/*.js` → `src/*.ts` → `dist/index.js`
- 构建工具：无 → tsup 8 (ESM bundle)
- 测试框架：手动测试 → Vitest 3
- 代码检查：oxlint (保留)
- 类型系统：无 → TypeScript strict

---

## [1.2.0] - 2026-03-28

### Added

- `--dry-run` 模式：预览项目创建过程，不实际执行任何操作
- CLI 版本更新检查：在主菜单显示时自动检查最新版本
- `getGitUser()` 工具函数：自动读取 Git 用户名作为默认作者
- `checkForUpdates()` 工具函数：轻量级 npm 版本检查
- oxlint 代码检查配置
- CHANGELOG.md 变更日志

### Fixed

- **`process.chdir()` 反模式**：`installDependencies()` 和 `initializeGitRepository()` 不再使用 `process.chdir()`，改用 `execSync(cmd, { cwd })` 选项，消除全局状态污染风险
- **`response.buffer()` 废弃 API**：替换为 `Buffer.from(await response.arrayBuffer())`，兼容 Node 20+ 内置 `fetch`
- **`tarao` 拼写错误**：修正为 `taro`（京东 Taro 跨端框架）
- **默认作者硬编码**：改为自动读取 `git config user.name`
- **`selectFromAll()` 硬编码分类**：改为基于 `TEMPLATE_CATEGORIES` 动态构建，新增模板无需修改展示逻辑
- **`fetch` timeout 用法**：从 `node-fetch` 的 `{ timeout }` 迁移到原生 `AbortSignal.timeout()`

### Changed

- 移除 `node-fetch` 依赖，使用 Node 20+ 内置 `fetch`（减少运行时依赖）
- 简化 `bin/index.js` 中的 `resolveLibPath()`，从 7 个候选路径精简为 2 个
- 移除 `bin/index.js` 中未使用的 `resolve` 导入

## [1.1.12] - Previous

### Features

- 多技术栈模板支持（Vue/React/uni-app/NestJS/Koa/Electron/Tauri）
- 智能包管理器检测，优先推荐 bun
- 四种模板选择方式：推荐/分类/搜索/全部
- 多级返回导航
- GitHub 镜像回退下载
- 文件复制进度展示
