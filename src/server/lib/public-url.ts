import type { Request } from 'express';

const SAFE_HOST_HEADER_RE = /^(?:\[[0-9a-fA-F:]+\]|[a-zA-Z0-9.-]+)(?::(\d{1,5}))?$/;

function parseValidBaseUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

function isValidHostHeader(host: string): boolean {
  const match = SAFE_HOST_HEADER_RE.exec(host);
  if (!match) {
    return false;
  }
  if (match[1]) {
    const port = Number(match[1]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return false;
    }
  }
  const hostnameOnly = host.replace(/:\d+$/, '');
  if (!hostnameOnly || hostnameOnly.startsWith('.') || hostnameOnly.endsWith('.') || hostnameOnly.includes('..')) {
    return false;
  }
  return true;
}

function getFallbackLocalUrl(): string {
  const rawPort = process.env.PORT || '3000';
  const port = /^\d{1,5}$/.test(rawPort) ? rawPort : '3000';
  return `http://localhost:${port}`;
}

/**
 * Resolve a safe public base URL without trailing slash.
 * Prefers PUBLIC_BASE_URL when configured, otherwise strictly validates req's Host header.
 */
export function resolvePublicBaseUrl(req: Request): string {
  const configured = process.env.PUBLIC_BASE_URL;
  if (configured && configured.trim()) {
    const parsedConfigured = parseValidBaseUrl(configured);
    if (parsedConfigured) {
      return parsedConfigured;
    }
  }

  const rawHost = (typeof req.get === 'function' ? req.get('host') : req.headers?.host) || '';
  const host = Array.isArray(rawHost) ? rawHost[0].trim() : rawHost.trim();
  if (!host || !isValidHostHeader(host)) {
    return getFallbackLocalUrl();
  }

  const proto = req.protocol === 'https' ? 'https' : 'http';
  try {
    const candidate = new URL(`${proto}://${host}`);
    if (
      candidate.username ||
      candidate.password ||
      candidate.pathname !== '/' ||
      candidate.search ||
      candidate.hash
    ) {
      return getFallbackLocalUrl();
    }
    return candidate.origin;
  } catch {
    return getFallbackLocalUrl();
  }
}
