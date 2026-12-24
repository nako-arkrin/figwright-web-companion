# Figwright Web Companion 1.0 — 完整功能开发版

基于 [Figwright v0.8.1](https://github.com/awdr74100/figwright/tree/276adde5f4ed1452e6650b23ce2d40ef556dfb2a)，保留 MIT 许可证和原作者署名。不是上游官方发行版；不包含上游可自动发布的 GitHub release workflow。原始 workflow 仅作为测试 fixture 留存。

## 功能

- 原版 147 个 MCP 工具和 2 个 MCP Prompts 均恢复注册，包括 Figma 节点、自动布局、组件、变体、变量、样式、原型、图像、截图、PDF/视频导出、代码项目分析、设计和代码双向映射、batch 和设计差异。
- macOS 菜单栏 / Windows 系统托盘：启动/停止本地服务、显示已连接插件数、复制配对码、复制 Codex MCP 配置、安装 Skills、打开 Figma 插件文件位置、可选登录时启动和退出。
- 发行包内包含 Electron 运行时、MCP、本机架构的 Node 原生解析器与编译完成的 Figma 插件，不要求最终用户单独安装 Node。开发源码构建需要 Node 24 / pnpm/npm。
- 首次运行弹窗确认安装两个完整的 Codex Skills（含原版 references），之后可从菜单手动安装。安装到 `~/.agents/skills/figwright-web-build`、`~/.agents/skills/figwright-web-codegen`；已存在的文件夹不覆盖，不删除原来的 MVP Skill。
- 服务只监听 127.0.0.1:3055；应用独占端口，退出后即使 Codex 仍运行也无法自动接管。客户端按本地生成的随机 64 位十六进制配对密钥认证。
- 每次配对重连均产生新的插件会话 ID，必须重新确认目标，不以同名文件恢复，不在断线时排队重放写操作。
- 原版工具保留，不过为了防止任意联网和本地服务探测，`import_image` 和 `set_image_fill` 的外部 URL 入参（含 batch）在配对模式明确拒绝；仍支持用户授权的本地 path/base64 data。没有隐藏放开网络权限。其他工具的注册齐全不代表所有真实 Figma 操作已验收。

## 如何使用开发版（先在空白测试文件验证）

1. Windows x64（如果已自行构建 ZIP）：解压整个 Portable ZIP，放在固定文件夹，再启动 Figwright.exe。无需手动安装 Node。不要只复制 exe，旁边的 resources 与 DLL 等必须保留。
2. macOS：推荐在本机按照下方构建步骤生成 .app（本机开发签名，不代表 Apple 公证）。Linux 交叉构建的 Apple Silicon .app 只作开发候选，不是可直接分发的已签名 App。若没有可验证的签名，请用源码本机重建；不要关闭 Gatekeeper 或其他系统安全保护。
3. 托盘中点击 Copy Codex MCP configuration，将 TOML 片段放入本机 Codex 的 `~/.codex/config.toml`（Windows 对应用户 home 下的 .codex 文件夹）。如果已经有 `[mcp_servers.figwright_web]` 及其 env 表，用新的完整片段替换这两段，其他配置保持原样，不重复定义。然后重启 Codex。片段通过密钥文件路径认证，默认审批为 prompt，未关闭工具审批。安装以后移动 App 位置，需要更新配置。
4. 托盘菜单 Show Figma plugin files 打开编译插件目录。复制**整个** figma-plugin 目录到用户独立开发目录；不直接修改签名 App 内的文件。Figma 桌面版使用官方 Development 插件开发/导入流程。如 Figma 要求它生成正式开发插件 ID，请新建一个开发插件，将此包的 dist 和 manifest 属性复制进去，保留 Figma 分配的实际 ID。包内 manifest ID 为本地开发占位符，不是已发布插件 ID。
5. 开一个空白文件，运行开发插件，在插件中粘贴托盘 Copy pairing code 的值。不要把密钥发到聊天、仓库或截图。Codex 先调用 ping、list_files，检查插件 Debug 页 session ID，再用 `use_file({sessionId: ...})` 明确绑定目标。不要使用按名字自动选文件。读选择、创建测试 Frame、回读验证。写、批量写、删除、导出和本地文件读写根据用户授权执行。
6. 托盘 Stop / Quit 后服务停止；原客户端无法抢占端口。重新启动与插件重连后需重新 list_files / use_file。不能确认先前写入是否执行时，检查画布后再重试。

## 建立原生 App（本机开发）

用 Node 24 LTS 与 pnpm。当前锁文件用 11.25.0 成功安装；上游声明 pnpm 12.23.0。
如果使用 pnpm 12，遵循当前官方安装方式，不修改锁文件绕过依赖检查。

```sh
# 解压源码包并进入 figwright-web
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
pnpm typecheck
npm ci --prefix companion

# macOS Apple Silicon（M 系列，macOS 本机执行）
npm run package --prefix companion -- darwin arm64
# Intel macOS（macOS 本机执行）
npm run package --prefix companion -- darwin x64
# Windows x64
npm run package --prefix companion -- win32 x64
# Windows ARM64
npm run package --prefix companion -- win32 arm64
```

输出到 release-artifacts 文件夹。Mac 默认采用本机开发 ad-hoc codesign 并 verify；若有合法开发者签名证书，可选择设置 FIGWRIGHT_MAC_SIGN_IDENTITY 使用正式签名，正式分发还需公证及验收。Windows 需单独进行生产签名。没有签名的发行预览不要绕过系统的警告。软件包不自动安装系统级服务，不需要管理员权限，不请求开机启动权限，除非用户选中菜单的 Start on login。

本机原生打包脚本自动做包内 Node 模式、原生 parser、MCP 147 工具和 2 prompts、独立服务停止的 smoke test。源码脚本也允许在 Linux 交叉构建 Windows；macOS 交叉构建默认拒绝，因为它无法进行本机代码签名。开发者可用 FIGWRIGHT_ALLOW_UNSIGNED_MAC_BUILD=1 生成仅供验收的未签名候选；不要把这种包当正式版对外分发。

## 安全与真实网页限制

本 App 是本地服务 + Figma Plugin API 的架构，不是操控 Figma 私有网页接口的浏览器脚本。浏览器内的原型仍需要 Figma 官方允许的插件分发方式和真实浏览器的本地网络权限（sandbox iframe 是否可访问 loopback 需要实测）。已有开发插件导入是桌面测试，不等于网页公开可用。

内部插件分发需符合 Figma 官方账号和组织资格；普通 Student 不等于官方 K–12 Education、Organization、Enterprise。本项目目前没有已发布的 Figma 社区插件；浏览器端仍需合法分发与实机验收。参考 [Figma 内部插件官方说明](https://help.figma.com/hc/en-us/articles/4404228629655-Create-internal-plugins-for-an-organization)。不要通过禁用 Chromium/Figma 安全策略、使用私有 API、绕开发布和权限检查来验证网页。

配对密钥不是对每个本机进程的沙箱；拥有该密钥的本机程序可接触已配对文件。务必保持密钥私密、启用 Codex 审批并确认确切目标，避免未经授权的写入/外传。原版项目分析和导出运行在 Codex 启动的 follower 进程中，仍需要工作目录与读写权限。MCP 结果可能进入 Codex 使用的模型上下文，design_diff 可能保存完整设计快照；不要将敏感文件/快照提交到公共仓库。

## 验收边界

Linux 测试模拟真实的 MCP stdio、认证后的本地 HTTP/WebSocket 和两份同名 Figma 测试会话，并非真实 Figma 网页编辑器。已经验证交叉构建 Windows x64、macOS Apple Silicon 的产物文件结构；真实 Windows 系统托盘、macOS 菜单栏和已合法分发插件的 Chrome 网页完整读写仍需逐机实测。正式发行还需对原版全部工具做实际 Figma 文件回归。

### 本次构建结果

- 2026-12-24：MCP / Figma 插件 build 与 monorepo typecheck 通过。
- 完整 Vitest 回归：274 个测试文件、3584 项通过（上游 release YAML 仅保留为测试数据，非活跃发布工作流）。
- Companion Node 测试 6 项通过；147 工具与 2 prompts 的完整注册、权限注解、同名隔离和停止服务已通过真实本地协议测试。
- 打包后的 Linux x64 Electron Node 模式、原生 OXC parser、本地项目扫描与服务退出均通过 smoke test。未宣称在真实 macOS/Windows GUI 或 Figma 浏览器内通过。
- runtime 的 npm audit（锁定生产依赖，2026-12-24）报告 0 已知漏洞；它不是完整安全审计，也不覆盖 Electron/Chromium 的所有缺陷。
