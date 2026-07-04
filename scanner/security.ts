import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const hostSafetyCache = new Map<string, Promise<boolean>>();

function isPrivateIpv4(address: string): boolean {
  const octets = address.split('.').map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part))) return true;

  const [a, b] = octets;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function isPrivateIpv6(address: string): boolean {
  const normalized = address.toLowerCase().split('%')[0];
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
  if (/^fe[89ab]/.test(normalized)) return true;
  if (normalized.startsWith('2001:db8:')) return true;

  const mapped = normalized.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  return mapped ? isPrivateIpv4(mapped) : false;
}

function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return isPrivateIpv4(address);
  if (version === 6) return isPrivateIpv6(address);
  return true;
}

async function resolvePublicHostname(hostname: string): Promise<boolean> {
  const normalized = hostname.toLowerCase().replace(/\.$/, '');
  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal')
  ) {
    return false;
  }

  if (isIP(normalized)) return !isPrivateAddress(normalized);

  try {
    const addresses = await lookup(normalized, { all: true, verbatim: true });
    return addresses.length > 0 && addresses.every(({ address }) => !isPrivateAddress(address));
  } catch {
    return false;
  }
}

export async function isPublicWebUrl(value: string | URL): Promise<boolean> {
  let url: URL;
  try {
    url = value instanceof URL ? value : new URL(value);
  } catch {
    return false;
  }

  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return false;

  let result = hostSafetyCache.get(url.hostname);
  if (!result) {
    result = resolvePublicHostname(url.hostname);
    hostSafetyCache.set(url.hostname, result);
  }
  return result;
}

export async function assertPublicWebUrl(value: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Enter a valid absolute URL.');
  }

  url.hash = '';
  if (!(await isPublicWebUrl(url))) {
    throw new Error('The URL must use HTTP(S) and resolve to a public internet address.');
  }
  return url;
}

export async function safeFetch(
  value: string | URL,
  init: RequestInit = {},
  options: { timeoutMs?: number; maxRedirects?: number; signal?: AbortSignal } = {},
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxRedirects = options.maxRedirects ?? 5;
  let url = await assertPublicWebUrl(String(value));

  for (let redirect = 0; redirect <= maxRedirects; redirect += 1) {
    const signals = [AbortSignal.timeout(timeoutMs)];
    if (options.signal) signals.push(options.signal);

    const response = await fetch(url, {
      ...init,
      redirect: 'manual',
      signal: AbortSignal.any(signals),
      headers: {
        'user-agent': 'SiteWatch/2.0 (+website-health-checker)',
        accept: '*/*',
        ...init.headers,
      },
    });

    if (response.status < 300 || response.status >= 400) return response;

    const location = response.headers.get('location');
    if (!location) return response;
    if (redirect === maxRedirects) {
      if (maxRedirects === 0) return response;
      throw new Error('Too many redirects.');
    }
    await response.body?.cancel();
    url = await assertPublicWebUrl(new URL(location, url).toString());
  }

  throw new Error('Request failed.');
}

export async function readLimitedText(response: Response, maxBytes = 2_000_000): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let output = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error(`Response exceeds the ${Math.round(maxBytes / 1_000_000)} MB scan limit.`);
    }
    output += decoder.decode(value, { stream: true });
  }
  return output + decoder.decode();
}

