# Figwright Web Companion

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A local, paired Figma MCP companion for Codex and compatible MCP clients. An independent MIT-licensed derivative of [Figwright v0.8.1](https://github.com/awdr74100/figwright/tree/276adde5f4ed1452e6650b23ce2d40ef556dfb2a), created by Roya. Original copyright and license retained. Not affiliated with Figma or the upstream project.

## Features

- Registers all 147 original MCP tools and two prompts for design-to-code and code-to-design workflows.
- Native macOS menu-bar / Windows system-tray companion with explicit start, stop, quit, pairing code and connection status.
- Local loopback relay, explicit pairing, exact Figma session binding and no automatic follower takeover after the app quits.
- Optional installation of both bundled Codex skills with references, preserving existing skill folders.
- Build scripts for self-contained macOS / Windows apps; the packaged executable includes a runtime so users do not have to install Node separately.

**Development preview:** the full local protocol test suite passed (3,584 tests) and the packaged Linux runtime smoke test passed. Native macOS/Windows GUI behavior, signing/notarization and real Figma browser distribution remain unverified. No Figma Community plugin has been published by this project. External URL image imports are deliberately refused in paired mode; supported local image paths and base64 remain available.

## Download

[1.0 development preview downloads](https://github.com/nako-arkrin/figwright-web-companion/releases/tag/v1.0.0-preview) include Windows x64, an unsigned macOS Apple Silicon candidate, and the standalone Figma development plugin. Verify the included SHA-256 checksums; see the release notes for limitations.

## Build locally

Requires Node 24 LTS, pnpm and npm. Run from the repository root:

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
pnpm typecheck
pnpm test --maxWorkers 4 --testTimeout 60000
npm ci --prefix companion
# macOS Apple Silicon (run on macOS)
npm run package --prefix companion -- darwin arm64
# macOS Intel (run on macOS)
npm run package --prefix companion -- darwin x64
# Windows x64
npm run package --prefix companion -- win32 x64
# Windows ARM64
npm run package --prefix companion -- win32 arm64
```

For source development, run `npm start --prefix companion` after building. Launch the companion, copy the MCP configuration from its tray menu, and use the official Figma desktop development-plugin flow on a disposable file. Real browser use requires official Figma plugin distribution and successful local-network permission checks. Do not bypass the browser or OS security protections.

- [完整中文说明 / detailed Chinese guide](COMPANION-FULL.md)
- [Original upstream documentation / full tool reference](UPSTREAM-README.md)
- [MIT license](LICENSE)

## License

MIT. Copyright (c) 2026-present Roya (upstream); modifications distributed under the same license. The original Figwright source, documentation and assets are attributed to [awdr74100/figwright](https://github.com/awdr74100/figwright). This repository does not publish the upstream npm package or Figma plugin.
