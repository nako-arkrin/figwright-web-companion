# Figwright Web — 0.1 experimental prototype

Upstream: [awdr74100/figwright v0.8.1](https://github.com/awdr74100/figwright/tree/v0.8.1), commit `276adde5f4ed1452e6650b23ce2d40ef556dfb2a`. MIT license and upstream credits retained. This is an independent development copy, not an official release.

## What is implemented

- Opt-in shared secret for the loopback WebSocket relay and follower HTTP endpoints. Unknown browser origins, missing/wrong secrets and legacy protocol downgrades are rejected.
- The Figma plugin asks for the code; the code is held in process/panel memory during the connection. No secret is shipped in the archive. The browser offers a fixed subprotocol plus a high-entropy credential; the server selects only the fixed protocol. Figma and the MCP server must be on one trusted machine.
- In paired mode, explicit `list_files` then `use_file` is required before Figma operations. A closed session cannot be rebound by matching a name alone.
- Disk-writing export/snapshot tools advertise write/destructive annotations.
- The plugin manifest restricts network to the loopback WebSocket. External image URLs are not enabled in this build.

## How to build

Use Node.js 24.11+ (24.x) or 26+, and pnpm 12.23.0:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

This prototype was built with Node 24 and compatible pnpm 11.25 using the frozen upstream lock file and disabled lifecycle install scripts; upstream declares pnpm 12.23.

## Local setup (test copy only)

1. Generate your own secret: `openssl rand -hex 32`. Never share it or commit your MCP configuration.
2. Use the built local server. Add to your private Codex config, replacing the two placeholders:

```toml
[mcp_servers.figwright_web]
command = "node"
args = ["/absolute/path/to/figwright-web/packages/mcp/dist/index.mjs"]
default_tools_approval_mode = "prompt"
enabled_tools = ["ping", "list_files", "use_file", "get_selection", "get_design_context", "create_frame", "create_text"]

[mcp_servers.figwright_web.env]
FIGWRIGHT_WEB_PAIRING_TOKEN = "YOUR_64_HEX_CHARACTER_SECRET"
```

Do not use `FIGWRIGHT_ALLOW_ANY_ORIGIN=1` and do not expose port 3055. Stop other Figwright server versions first; all paired MCP processes must use the same secret. A trusted local OS user/process is still the boundary; this is not a remote or multi-tenant service.

3. For development only, import `packages/plugin/manifest.json` into Figma desktop (Plugins → Development → Import plugin from manifest). This does **not** make an unpublished development plugin available in the web editor. Open a disposable file; run Figwright Web (Prototype); paste the code into its panel and pair. Confirm the active session with `list_files`, then `use_file` using that session ID, before reading/creating a test frame.
4. For the intended browser-only usage, a separately authorized Figma plugin publication/organization distribution and real browser test are still required. Figma or Chrome may block the iframe's loopback permission. Do not disable browser security or replace the official Plugin API with private web endpoints to work around this.

## Verification status / next milestone

- Source and bundled MCP/plugin were built locally; mock-plugin integration is not real Figma.
- Real loopback WebSocket/HTTP authentication tested, alongside a synthetic plugin which supports MCP read and frame creation. Wrong code/foreign origin and unbound target must fail.
- Next: one approved development/publication path; verify Chrome local network permission in Figma's actual sandbox; check a new frame and subsequent read visibly in a disposable design. Then decide the release identity and repository.
- No external publication or real Figma file changes were made by this prototype work.

Figma official [manifest](https://developers.figma.com/docs/plugins/manifest/) / [development plugins](https://help.figma.com/hc/en-us/articles/360042786733-Create-a-classic-plugin-for-development) / [publication](https://help.figma.com/hc/en-us/articles/360042293394-Publish-classic-plugins-to-the-Figma-Community), Chrome [Local Network Access](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access).

## Archive notes

This archive contains source and built server/plugin files, without installed dependencies, credentials, Git history, or two large upstream demonstration videos (available in the original repository). The upstream automatic publishing workflow is intentionally omitted from the archive to avoid accidentally releasing an experimental fork. Install dependencies locally before launching the built MCP server. A clean all-tests rerun is still pending; do not treat individual reruns as an all-green release gate.

Verification on this development run: server and plugin builds passed; MCP and Vue TypeScript checks passed; 159 targeted pairing/relay/local-access/follower/routing tests plus 37 targeted dispatch/reload tests and 3 MCP wire tests passed. The plugin relay/composable regression tests passed (60), and the subsequent relay-client suite including the 2 added pairing tests passed (34). The wire test uses a synthetic plugin, not the real Figma editor. The initial full suite finished with 3,575 passing and 3 failing: one old same-name-rebind expectation and two tests exceeding their 5-second limit. The corrected rebind tests passed, and both timeout-affected files passed a separate 34-test run with a 30-second allowance. No live Figma browser test or clean all-suite rerun yet.
