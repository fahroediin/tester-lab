/*
 * tester-lab - Non-LLM Automated Test Script Generator
 * Copyright (c) 2026 Imam Fahrudin
 *
 * SPDX-License-Identifier: LicenseRef-Proprietary-Commercial
 * Proprietary & Commercial License (All Rights Reserved).
 * See the LICENSE file in the project root for full license text.
 */

export interface TtlCacheOptions {
  ttlMs: number;
  maxEntries?: number;
  now?: () => number;
}

interface CacheEntry<V> {
  value: V;
  expiresAt: number;
}

/**
 * Bounded in-memory TTL cache.
 * - ttlMs <= 0 disables caching (get returns undefined, set is a no-op).
 * - When capacity is reached, evicts the oldest inserted entry (FIFO).
 */
export class TtlCache<K, V> {
  private readonly store = new Map<K, CacheEntry<V>>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(options: TtlCacheOptions) {
    this.ttlMs = Number.isFinite(options.ttlMs) && options.ttlMs > 0 ? options.ttlMs : 0;
    this.maxEntries =
      options.maxEntries && Number.isFinite(options.maxEntries) && options.maxEntries > 0
        ? Math.floor(options.maxEntries)
        : 1000;
    this.now = options.now || (() => Date.now());
  }

  public get(key: K): V | undefined {
    if (this.ttlMs <= 0) return undefined;
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (this.now() >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  public set(key: K, value: V): void {
    if (this.ttlMs <= 0) return;
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { value, expiresAt: this.now() + this.ttlMs });
  }

  public delete(key: K): boolean {
    return this.store.delete(key);
  }

  public deleteWhere(predicate: (value: V, key: K) => boolean): number {
    let removed = 0;
    for (const [key, entry] of this.store.entries()) {
      if (predicate(entry.value, key)) {
        this.store.delete(key);
        removed++;
      }
    }
    return removed;
  }

  public clear(): void {
    this.store.clear();
  }

  public get size(): number {
    return this.store.size;
  }
}
