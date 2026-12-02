/*
 * tester-lab - Non-LLM Automated Test Script Generator
 * Copyright (c) 2026 Imam Fahrudin
 *
 * SPDX-License-Identifier: LicenseRef-Proprietary-Commercial
 * Proprietary & Commercial License (All Rights Reserved).
 * See the LICENSE file in the project root for full license text.
 */
/**
 * URL Guard — SSRF Defense
 *
 * Validates outbound target URLs for the recorder proxy so an authenticated
 * user cannot coerce the server into fetching internal/loopback/link-local
 * resources or cloud metadata endpoints.
 */

import dns from 'node:dns/promises';

export function isValidHttpUrl(target: string): boolean {
  try {
    const parsed = new URL(target);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Parse a dotted-quad IPv4 string into its 4 octets, or null if not IPv4. */
function parseIpv4(host: string): number[] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    octets.push(n);
  }
  return octets;
}

/** True when the IPv4 octets fall inside a private / reserved / loopback range. */
function isPrivateIpv4(octets: number[]): boolean {
  const [a, b] = octets as [number, number, number, number];
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local + cloud metadata (169.254.169.254)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 192 && b === 0 && octets[2] === 0) return true; // 192.0.0.0/24
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a >= 224) return true; // multicast + reserved + 255.255.255.255
  return false;
}

/** Basic checks for internal IPv6 literals (loopback, unique-local, link-local, mapped v4). */
function isPrivateIpv6(host: string): boolean {
  let h = host;
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
  h = h.toLowerCase();
  if (h === '::1' || h === '::') return true;
  if (h.startsWith('fe80') || h.startsWith('fc') || h.startsWith('fd')) return true;
  // IPv4-mapped / embedded, dotted form (e.g. ::ffff:127.0.0.1).
  const v4 = h.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (v4 && v4[1]) {
    const octets = parseIpv4(v4[1]);
    if (octets && isPrivateIpv4(octets)) return true;
  }
  // IPv4-mapped, hex form. Node's URL parser compresses the embedded v4 to two
  // hex groups (e.g. ::ffff:127.0.0.1 -> ::ffff:7f00:1), which the dotted match
  // above misses. Decode the last two groups back into four octets and re-check.
  const mapped = h.match(/::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mapped && mapped[1] && mapped[2]) {
    const hi = parseInt(mapped[1], 16);
    const lo = parseInt(mapped[2], 16);
    const octets = [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
    if (isPrivateIpv4(octets)) return true;
  }
  return false;
}

export interface UrlSafetyResult {
  ok: boolean;
  reason?: string;
}

const CLOUD_METADATA_HOSTS = new Set([
  'metadata.google.internal',
  'metadata.goog',
  '100.100.100.200'
]);

/** Decode dotted or hex IPv4-mapped IPv6 addresses into 4 IPv4 octets, if present. */
function extractMappedIpv4(host: string): number[] | null {
  let h = host.toLowerCase();
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);

  const dotted = h.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (dotted && dotted[1]) {
    const octets = parseIpv4(dotted[1]);
    if (octets) return octets;
  }

  const mapped = h.match(/::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mapped && mapped[1] && mapped[2]) {
    const hi = parseInt(mapped[1], 16);
    const lo = parseInt(mapped[2], 16);
    return [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
  }
  return null;
}

/** True when a hostname/IP targets link-local or cloud instance metadata endpoints. */
export function isCloudMetadataHost(rawHost: string): boolean {
  let h = rawHost.toLowerCase();
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
  if (CLOUD_METADATA_HOSTS.has(h)) return true;

  const ipv4 = parseIpv4(h) ?? extractMappedIpv4(h);
  if (ipv4 && ipv4[0] === 169 && ipv4[1] === 254) return true;
  if (h.startsWith('fe80')) return true;
  return false;
}

function checkInternalHostname(host: string): UrlSafetyResult {
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return { ok: false, reason: 'Access to internal hostnames is not allowed' };
  }

  const ipv4 = parseIpv4(host);
  if (ipv4 && isPrivateIpv4(ipv4)) {
    return { ok: false, reason: 'Access to private / reserved IP ranges is not allowed' };
  }

  if (host.includes(':') && isPrivateIpv6(host)) {
    return { ok: false, reason: 'Access to internal IPv6 ranges is not allowed' };
  }

  return { ok: true };
}

/**
 * Reject non-http(s) URLs and any host that resolves to an internal name or a
 * private/reserved IP literal. Hostname-based (does not perform DNS resolution),
 * so DNS-rebinding to an internal address is a known residual risk.
 */
export function assertSafeProxyUrl(target: string): UrlSafetyResult {
  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return { ok: false, reason: 'Invalid URL' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Only http and https protocols are allowed' };
  }

  return checkInternalHostname(parsed.hostname.toLowerCase());
}

/**
 * Validate Playwright runner navigation targets. Always blocks non-http(s)
 * schemes (such as file://) and cloud metadata endpoints even when private
 * staging networks are explicitly enabled via RUNNER_ALLOW_PRIVATE_NETWORK.
 */
export function assertSafeRunnerUrl(target: string, allowPrivateNetwork = false): UrlSafetyResult {
  if (target === 'about:blank') return { ok: true };

  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return { ok: false, reason: 'Invalid URL' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: `Protocol ${parsed.protocol} is not allowed in test runner` };
  }

  const host = parsed.hostname.toLowerCase();
  if (isCloudMetadataHost(host)) {
    return { ok: false, reason: 'Access to cloud metadata / link-local hosts is not allowed' };
  }

  if (!allowPrivateNetwork) {
    return checkInternalHostname(host);
  }

  return { ok: true };
}

export interface DnsLookupEntry {
  address: string;
  family: number;
}

export type DnsLookupFn = (hostname: string, options: { all: true }) => Promise<DnsLookupEntry[]>;

export interface ResolveSafetyOptions {
  allowPrivateNetwork?: boolean;
  lookup?: DnsLookupFn;
}

function isRestrictedIpAddress(address: string, allowPrivateNetwork: boolean): boolean {
  if (isCloudMetadataHost(address)) return true;
  if (allowPrivateNetwork) return false;

  const ipv4 = parseIpv4(address);
  if (ipv4) return isPrivateIpv4(ipv4);
  if (address.includes(':')) return isPrivateIpv6(address);
  return false;
}

/**
 * Validate a URL syntactically and verify resolved DNS records do not point to
 * cloud metadata or (when allowPrivateNetwork is false) private/loopback IPs.
 */
export async function resolveAndAssertSafeUrl(
  target: string,
  options: ResolveSafetyOptions = {}
): Promise<UrlSafetyResult> {
  const allowPrivateNetwork = options.allowPrivateNetwork ?? false;
  const syntaxCheck = assertSafeRunnerUrl(target, allowPrivateNetwork);
  if (!syntaxCheck.ok) return syntaxCheck;

  let host: string;
  try {
    host = new URL(target).hostname.toLowerCase();
  } catch {
    return { ok: false, reason: 'Invalid URL' };
  }

  const normalized = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (parseIpv4(normalized) !== null || normalized.includes(':')) {
    return { ok: true };
  }

  const lookupFn: DnsLookupFn = options.lookup || ((h, opts) => dns.lookup(h, opts));
  try {
    const records = await lookupFn(normalized, { all: true });
    for (const rec of records) {
      if (isRestrictedIpAddress(rec.address, allowPrivateNetwork)) {
        return { ok: false, reason: 'Target hostname resolved to a restricted or private IP address' };
      }
    }
  } catch {
    // Allow unresolvable hosts (e.g., offline unit tests with mocked fetch) to fail at transport layer
  }

  return { ok: true };
}
