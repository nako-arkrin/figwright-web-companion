import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Web support is opt-in. A token must be generated locally, never embedded in a distributable build.
export const pairingToken = (): string | undefined => {
  const direct = process.env.FIGWRIGHT_WEB_PAIRING_TOKEN;
  const file = process.env.FIGWRIGHT_WEB_TOKEN_FILE;
  if (direct !== undefined) return direct;
  if (file === undefined) return undefined;
  try {
    return readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
};

export const companionRole = (): string | undefined => process.env.FIGWRIGHT_COMPANION_ROLE;
export const companionMvp = (): boolean => process.env.FIGWRIGHT_WEB_MVP === '1';
export const MVP_TOOL_NAMES = new Set([
  'ping',
  'list_files',
  'use_file',
  'get_selection',
  'get_design_context',
  'create_frame',
]);

export const validPairingToken = (value: string): boolean => /^[a-f0-9]{64}$/.test(value);
export const PAIR_PROTOCOL = 'figwright-web-v1';
const PREFIX = 'figwright-pair.';

export const pairingMatches = (candidate: string | undefined): boolean => {
  const expected = pairingToken();
  return (
    expected !== undefined &&
    validPairingToken(expected) &&
    candidate !== undefined &&
    validPairingToken(candidate) &&
    timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(expected, 'hex'))
  );
};

export const pairedWebSocket = (
  origin: string | undefined,
  protocols: string | undefined,
): boolean => {
  // The Figma plugin sandbox may have an opaque origin. The secret, not that origin, authenticates it.
  if (origin !== 'null' && origin !== 'https://www.figma.com' && origin !== 'https://figma.com')
    return false;
  const parts = protocols?.split(',').map(part => part.trim()) ?? [];
  const credential = parts.find(part => part.startsWith(PREFIX));
  return parts.includes(PAIR_PROTOCOL) && pairingMatches(credential?.slice(PREFIX.length));
};

export const pairingHeaders = (): Record<string, string> => {
  const token = pairingToken();
  return token === undefined ? {} : { 'x-figwright-pairing': token };
};

export const pairedHttp = (header: string | string[] | undefined): boolean =>
  pairingToken() === undefined || (typeof header === 'string' && pairingMatches(header));

// In the companion, the plugin can only contact loopback. Do not turn URL imports into
// an unrestricted local fetch proxy. All image tools still accept local files or bytes.
export const refuseExternalImageUrls = (tool: string, args: unknown): boolean => {
  const value = args as { url?: unknown; ops?: unknown } | null;
  if (tool === 'import_image' || tool === 'set_image_fill') return value?.url !== undefined;
  if (tool === 'batch' && Array.isArray(value?.ops))
    return value.ops.some((op: { tool?: string; params?: unknown } | null) =>
      op?.tool !== undefined && refuseExternalImageUrls(op.tool, op.params));
  return false;
};
