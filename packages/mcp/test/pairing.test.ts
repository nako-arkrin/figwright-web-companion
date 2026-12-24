import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';

import { attachLeaderEndpoints } from '../src/election/leader-endpoints.js';
import { pairedHttp, pairedWebSocket, pairingHeaders, PAIR_PROTOCOL } from '../src/pairing.js';
import { Relay } from '../src/relay/relay.js';

const key = 'a'.repeat(64);
const offers = (value: string): string => `${PAIR_PROTOCOL}, figwright-pair.${value}`;
afterEach(() => {
  delete process.env.FIGWRIGHT_WEB_PAIRING_TOKEN;
});

describe('explicit web pairing', () => {
  it('requires the secret and permits a Figma sandbox origin', () => {
    process.env.FIGWRIGHT_WEB_PAIRING_TOKEN = key;
    expect(pairedWebSocket('null', offers(key))).toBe(true);
    expect(pairedWebSocket('https://www.figma.com', offers(key))).toBe(true);
    expect(pairedWebSocket('https://evil.example', offers(key))).toBe(false);
    expect(pairedWebSocket(undefined, offers(key))).toBe(false);
    expect(pairedWebSocket('null', offers('b'.repeat(64)))).toBe(false);
    expect(pairedWebSocket('null', PAIR_PROTOCOL)).toBe(false);
    expect(pairedWebSocket('null', undefined)).toBe(false);
  });
  it('fails closed with an invalid configured token', () => {
    process.env.FIGWRIGHT_WEB_PAIRING_TOKEN = '';
    expect(pairedWebSocket('null', offers(''))).toBe(false);
    expect(pairedHttp('')).toBe(false);
  });
  it('blocks unauthenticated follower HTTP calls when enabled', () => {
    process.env.FIGWRIGHT_WEB_PAIRING_TOKEN = key;
    expect(pairedHttp(key)).toBe(true);
    expect(pairedHttp(undefined)).toBe(false);
    expect(pairedHttp([key])).toBe(false);
    expect(pairingHeaders()).toEqual({ 'x-figwright-pairing': key });
  });
  it('does not enable web pairing implicitly', () => {
    expect(pairedWebSocket('null', offers(key))).toBe(false);
    expect(pairedHttp(undefined)).toBe(true);
  });
});

describe('paired relay on a real loopback socket', () => {
  it('rejects unauthenticated WebSocket and HTTP before session creation', async () => {
    process.env.FIGWRIGHT_WEB_PAIRING_TOKEN = key;
    const http = createServer();
    await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve));
    const port = (http.address() as AddressInfo).port;
    const relay = new Relay({ server: http, serverVersion: 'test' });
    const detach = attachLeaderEndpoints(http, { relay, serverVersion: 'test' });
    const sockets: WebSocket[] = [];
    try {
      const attempt = (origin: string, protocols: string[]): Promise<string> =>
        new Promise(resolve => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}`, protocols, { origin });
          sockets.push(ws);
          ws.once('open', () => resolve(ws.protocol));
          ws.once('error', () => resolve('rejected'));
        });
      expect(await attempt('null', [PAIR_PROTOCOL])).toBe('rejected');
      expect(await attempt('https://evil.example', [PAIR_PROTOCOL, 'figwright-pair.' + key])).toBe(
        'rejected',
      );
      expect(await attempt('null', [PAIR_PROTOCOL, 'figwright-pair.' + key])).toBe(PAIR_PROTOCOL);
      expect((await fetch(`http://127.0.0.1:${port}/ping`)).status).toBe(403);
      const ping = await fetch(`http://127.0.0.1:${port}/ping`, { headers: pairingHeaders() });
      expect(ping.status).toBe(200);
      expect(await ping.json()).toMatchObject({ pairedMode: true });
    } finally {
      for (const ws of sockets) ws.terminate();
      detach();
      await relay.stop();
      http.closeAllConnections();
      await new Promise<void>(resolve => http.close(() => resolve()));
    }
  });
});
