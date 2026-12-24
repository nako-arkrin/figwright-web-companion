# Web compatibility validation (2026-12-24)

This is an independent, **unpublished Figma classic development-plugin candidate**. The official Figma web editor is not yet verified.

## Changes

- Pairing now uses a button and Enter key handler, not form submission. The Chromium sandbox without `allow-forms` blocked the original form.
- The primary manifest targets Figma Design and Dev Mode; Figma documents that Dev Mode and FigJam cannot be combined. A separate FigJam manifest is included without Dev Mode's inspect capability. Both are development placeholders; retain the actual separate Figma-issued IDs when importing.
- No change to relay authentication, network allowlist, or permissions. The only allowed WebSocket target remains `ws://127.0.0.1:3055`.

## Evidence

Tested with real Chromium 158.0.8127.0, browser sandbox enabled, compiled plugin UI and paired local MCP service on a disposable fixture. The original form failed with "Blocked form submission" in an opaque-origin sandbox. After changing to a button, the server reported one authenticated plugin session.

A second synthetic secure HTTPS cross-origin iframe (route-served reserved .example test URLs, not real Figma) with no `loopback-network` delegation reported permission denied. Chromium refused the same WebSocket with `ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS`. This does not prove Figma's actual iframe has the same policy: it demonstrates the need to verify it.

The relay and panel-chrome test suites passed 43 tests, including click and Enter keyboard regression. This is not a live Figma read/write test.

## Reproduce

Build first (`pnpm install --frozen-lockfile --ignore-scripts` and `pnpm build`). In a clean dev machine with Python Playwright available and an installed Chromium, run:

```sh
python companion/test/browser-probe.py --chromium /path/to/chromium
```

Or omit the executable argument to use the Chromium installed by Playwright. Port 3055 must be free. The fixture starts its own local service with a temporary random pairing token and shuts it down when done. It never performs a Figma design operation or contacts a live website.

## Remaining path to browser use

[Figma's official quickstart](https://developers.figma.com/docs/plugins/plugin-quickstart-guide/) requires its desktop application to develop and import classic plugins. [Internal distribution](https://help.figma.com/hc/en-us/articles/4404228629655-Create-internal-plugins-for-an-organization) requires an eligible organization / K–12 Education / Enterprise plan. [Community publication](https://help.figma.com/hc/en-us/articles/360042293394-Publish-classic-plugins-to-the-Figma-Community) requires desktop submission, two-factor authentication, and review. Do not publish a plugin that has not been tested or disable browser security.

Even with an authorized distribution path, real Figma iframe permissions must be validated. [Chrome's local network guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access) describes the needed permissions-policy delegation for cross-origin iframes.
