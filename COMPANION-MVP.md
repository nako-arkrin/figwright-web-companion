# Figwright Web MVP 0.2 — 本地伴侣 App

基于上游 Figwright v0.8.1（MIT，保留署名与源码），在 0.1 的安全配对原型上新增桌面伴侣。独立实验包，尚未发布 Figma 插件或打包签名的 macOS/Windows 安装程序。

## 最小功能

- macOS 菜单栏 / Windows 系统托盘（Electron Tray）。启动、停止、退出、连接状态与配对码。
- 桌面 App 独占本地服务的生命周期；Codex 只做 follower。退出或停止，不会由 Codex 自动抢占端口重建服务。
- 仅开放六个 MCP 工具：`ping`、`list_files`、`use_file`、`get_selection`、`get_design_context`、`create_frame`。原版其他工具源码没有删除，待 MVP 验证后逐步恢复。
- 首次运行经用户确认自动安装 MVP Skill 到 `~/.agents/skills/figwright-web-mvp/SKILL.md`，已有同名 Skill 不覆盖。菜单也可以手动安装。
- 托盘中可复制 Codex MCP 配置、复制本地配对码。配对码随机生成并保存在 App 用户目录；不会出现在示例配置或本代码包里。

## 开发运行方式（不是免依赖正式安装器）

1. 解压并进入 `figwright-web`，安装 Node 24 LTS。MCP 发行包需要其依赖，执行 `pnpm install --frozen-lockfile`（上游声明 pnpm 12.23）。已带构建产物；若修改源码，运行 `pnpm build`。
2. 首次安装托盘 App 依赖，运行 `npm ci --prefix companion`。依赖已锁定，Electron 会下载该平台运行时。
3. 执行 `npm start --prefix companion`，此为开发启动方式。App 启动本机 127.0.0.1:3055 服务，并显示托盘状态。
4. 菜单选择 Copy Codex MCP configuration，复制到本地 Codex 的 `~/.codex/config.toml`。如 Codex 找不到 Node，请把 command 换成 Node 的绝对路径。首次运行可以确认安装 Skill。
5. 开发验证时，在 Figma 桌面版导入 `packages/plugin/manifest.json`。在一个空白测试文件打开 Figwright Web (Prototype)，从托盘复制配对码到插件。Codex 执行 ping/list_files，明确 use_file 绑定会话，再读选区/创建一个 Frame。
6. 关闭/退出托盘 App，持续运行的 Codex 不能自行接管生产服务。关闭插件继续前请重新确认目标，不按同名恢复。

## 已验证

- Node 24 下构建 MCP 与 Figma 插件，0.1 类型检查及目标回归；0.2 MCP 构建通过。
- 本地真实回环 service start/stop：配对、HTTP 拒绝未认证请求，MCP 列表只有六个工具，退出后客户端仍运行却不能自动占据端口。
- 托盘核心逻辑 4 项 Node 测试通过（随机私有配对、Skill 安装/保留、配置、服务退出）。
- MCP wire 4 项选定测试通过：含两个真实子进程（服务+Codex follower）和模拟 Figma 插件，读选区、创建 Frame，未绑定目标拒绝，delete 不开放。
- Electron 原生 macOS/Windows 托盘 UI、签名与安装器未在真实对应平台验证。Figma 实际网页版 sandbox 也未验证。此前全量回归并非一次全绿；参阅 0.1 的 WEB-PROTOTYPE.md，0.2 还需要全量 CI。

## 下一阶段

先取得合法 Figma 网页端插件加载/分发方式，在真实 Chrome 与 Figma 内验证 loopback 网络权限，不使用私有接口或关闭浏览器安全机制。接着构建和测试原生安装程序，正式产品应打包 Node 运行时和跨平台客户端启动器，免用户手动安装/运行命令，再按风险逐步恢复原版工具。Figma 插件发布、GitHub 建仓均需用户另行授权；当前采用源码包迭代。
