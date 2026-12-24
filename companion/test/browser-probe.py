"""Opt-in real-browser probe against synthetic pages, not a Figma service or file."""
from argparse import ArgumentParser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import json
import os
import secrets
import subprocess
import threading
import time
import urllib.request

from playwright.sync_api import sync_playwright

parser = ArgumentParser()
parser.add_argument("--chromium", help="Optional installed Chromium executable")
args = parser.parse_args()
root = Path(__file__).resolve().parents[2]
entry = root / "packages/mcp/dist/index.mjs"
html = (root / "packages/plugin/dist/index.html").read_text(encoding="utf-8")
token = secrets.token_hex(32)
env = dict(os.environ)
for key in ("FIGWRIGHT_WEB_TOKEN_FILE", "FIGWRIGHT_ALLOW_ANY_ORIGIN"):
    env.pop(key, None)
env.update(FIGWRIGHT_WEB_PAIRING_TOKEN=token, FIGWRIGHT_COMPANION_ROLE="service",
           FIGWRIGHT_WEB_MVP="0", FIGWRIGHT_PORT="3055")
csp = ("default-src 'self' data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
       "connect-src ws://127.0.0.1:3055; img-src 'self' data:")

def status():
    req = urllib.request.Request("http://127.0.0.1:3055/ping",
                                 headers={"x-figwright-pairing": token})
    with urllib.request.urlopen(req, timeout=2) as r:
        return json.load(r)

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        plugin = self.path == "/plugin"
        content = html if plugin else '<iframe sandbox="allow-scripts" src="/plugin"></iframe>'
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        if plugin:
            self.send_header("Content-Security-Policy", csp)
        self.end_headers()
        self.wfile.write(content.encode())

def wait_count(count, seconds=12):
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        if status()["plugins"] == count:
            return True
        time.sleep(.2)
    return False

def pair(page):
    iframe = page.frame_locator("iframe")
    iframe.locator("#pairing-code").fill(token)
    iframe.get_by_text("Pair with local MCP", exact=True).click()

service = subprocess.Popen(["node", str(entry)], env=env, stdin=subprocess.PIPE,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(40):
        try:
            if status()["leaderPid"] == service.pid:
                break
        except Exception:
            time.sleep(.15)
    else:
        raise RuntimeError("Could not start an isolated service; is port 3055 occupied?")
    http = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=http.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        # Keep Chromium's sandbox and default network policy enabled.
        kwargs = {"executable_path": args.chromium} if args.chromium else {}
        browser = pw.chromium.launch(headless=True, chromium_sandbox=True, **kwargs)
        print("Chromium", browser.version)
        page = browser.new_page()
        page.goto("http://127.0.0.1:" + str(http.server_port))
        pair(page)
        assert wait_count(1), "Compiled UI failed to pair from a local opaque sandbox iframe"
        print("PASS: local opaque iframe paired using actual plugin UI")
        page.close()
        assert wait_count(0), "Browser session did not disconnect"

        page = browser.new_page()
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        # Reserved .example names, served entirely as synthetic Playwright fixtures.
        # No real websites are intercepted, no security policy is relaxed.
        def route_fixture(route):
            if "plugin-web-test.example" in route.request.url:
                route.fulfill(status=200, headers={"Content-Type": "text/html; charset=utf-8",
                                  "Content-Security-Policy": csp}, body=html)
            else:
                route.fulfill(status=200, content_type="text/html",
                              body='<iframe sandbox="allow-scripts" src="https://plugin-web-test.example/index.html"></iframe>')
        page.route("https://**.example/**", route_fixture)
        page.goto("https://figwright-web-test.example/host")
        frame = page.frame_locator("iframe").locator("#pairing-code")
        frame.wait_for()
        permission = page.frames[-1].evaluate("""async () => ({
            secure: isSecureContext, origin: self.origin,
            feature: document.featurePolicy?.allowsFeature('loopback-network'),
            permission: await navigator.permissions.query({name:'loopback-network'})
                .then(x => x.state).catch(() => 'unsupported')
        })""")
        print("Synthetic HTTPS iframe permission:", json.dumps(permission))
        pair(page)
        if wait_count(1, seconds=5):
            print("HTTPS fixture paired; inspect this browser version's policy before drawing conclusions.")
        else:
            print("HTTPS fixture did not pair; console:", "\n".join(dict.fromkeys(errors)))
        browser.close()
    http.shutdown()
finally:
    service.stdin.close()
    try:
        service.wait(timeout=5)
    except subprocess.TimeoutExpired:
        service.terminate()
        service.wait(timeout=5)
