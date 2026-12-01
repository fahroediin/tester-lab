import crypto from 'crypto';
import { supabase } from './supabase-client.js';
import type { User } from './auth-store.js';
import { apiKeyAuthCache, lastUsedWriteLimiter, invalidateApiKeyCacheById } from './lib/auth-cache.js';

export interface ApiKeyRecord {
  id: string;
  userId: string;
  name: string;
  keyPrefix: string;
  status: 'active' | 'revoked';
  createdAt: string;
  lastUsedAt?: string;
  revokedAt?: string;
}

export interface GeneratedApiKey extends ApiKeyRecord {
  rawKey: string;
}

interface ApiKeyRow {
  id: string;
  user_id: string;
  name: string;
  key_hash: string;
  key_prefix: string;
  status: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

function rowToRecord(row: ApiKeyRow): ApiKeyRecord {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    keyPrefix: row.key_prefix,
    status: row.status as 'active' | 'revoked',
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at || undefined,
    revokedAt: row.revoked_at || undefined
  };
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

/**
 * Generate a new API key for a user.
 * Returns the raw key string ONLY once upon creation.
 */
export async function generateApiKey(userId: string, name: string = 'Default API Key'): Promise<GeneratedApiKey> {
  const trimmedName = (name || '').trim() || 'Default API Key';

  // Disallow duplicate API Key name/description for the same user (active or revoked)
  const { data: existingKey } = await supabase
    .from('api_keys')
    .select('id, name')
    .eq('user_id', userId)
    .ilike('name', trimmedName)
    .limit(1)
    .single();

  if (existingKey) {
    throw new Error(`An API key with the name "${trimmedName}" already exists. Please choose a different name.`);
  }

  const randomBytes = crypto.randomBytes(32).toString('hex');
  const rawKey = `tl_live_${randomBytes}`;
  const keyHash = hashApiKey(rawKey);
  const keyPrefix = `${rawKey.substring(0, 16)}...${rawKey.substring(rawKey.length - 4)}`;

  const { data, error } = await supabase
    .from('api_keys')
    .insert({
      user_id: userId,
      name: trimmedName,
      key_hash: keyHash,
      key_prefix: keyPrefix,
      status: 'active'
    })
    .select()
    .single();

  if (error || !data) {
    console.error('Failed to create API key in Supabase:', error);
    throw new Error('Failed to generate API key');
  }

  return {
    ...rowToRecord(data),
    rawKey
  };
}

/**
 * Get all API keys for a specific user (excluding hashes).
 */
export async function getUserApiKeys(userId: string): Promise<ApiKeyRecord[]> {
  const { data, error } = await supabase
    .from('api_keys')
    .select('id, user_id, name, key_prefix, status, created_at, last_used_at, revoked_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Failed to fetch user API keys:', error);
    return [];
  }

  return (data || []).map((row) => ({
    id: row.id,
    userId: row.user_id,
    name: row.name,
    keyPrefix: row.key_prefix,
    status: row.status as 'active' | 'revoked',
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at || undefined,
    revokedAt: row.revoked_at || undefined
  }));
}

/**
 * Revoke an API key.
 */
export async function revokeApiKey(userId: string, keyId: string): Promise<boolean> {
  const { error } = await supabase
    .from('api_keys')
    .update({
      status: 'revoked',
      revoked_at: new Date().toISOString()
    })
    .eq('id', keyId)
    .eq('user_id', userId);

  if (error) {
    console.error('Failed to revoke API key:', error);
    return false;
  }

  invalidateApiKeyCacheById(keyId);
  return true;
}

/**
 * Hard delete an API key while preserving all historical usage logs.
 */
export async function deleteApiKey(userId: string, keyId: string): Promise<boolean> {
  // Preserve logs: attach the key's name to logs and decouple the foreign key
  try {
    const { data: keyRecord } = await supabase
      .from('api_keys')
      .select('name')
      .eq('id', keyId)
      .single();

    if (keyRecord && keyRecord.name) {
      await supabase
        .from('api_key_usage_logs')
        .update({
          key_name: keyRecord.name,
          api_key_id: null
        })
        .eq('api_key_id', keyId);
    }
  } catch (logErr: unknown) {
    console.warn('Failed to decouple usage logs before key deletion:', (logErr as Error).message || logErr);
  }

  const { error } = await supabase
    .from('api_keys')
    .delete()
    .eq('id', keyId)
    .eq('user_id', userId);

  if (error) {
    console.error('Failed to delete API key:', error);
    return false;
  }

  invalidateApiKeyCacheById(keyId);
  return true;
}

export interface ApiKeyAuthResult {
  user: User;
  apiKey: ApiKeyRecord;
}

export interface ApiKeyUserRow {
  id: string;
  username: string;
  email: string;
  password_hash: string;
  role: string;
  status: string;
  created_at: string;
}

export interface ValidateApiKeyDeps {
  fetchKeyRecord?: (keyHash: string) => Promise<ApiKeyRow | null>;
  fetchUserRow?: (userId: string) => Promise<ApiKeyUserRow | null>;
  touchLastUsed?: (keyId: string, timestampIso: string) => Promise<void> | void;
}

function scheduleLastUsedTouch(
  keyId: string,
  touchFn?: (keyId: string, timestampIso: string) => Promise<void> | void
): void {
  if (lastUsedWriteLimiter.get(keyId)) return;
  lastUsedWriteLimiter.set(keyId, Date.now());
  const nowIso = new Date().toISOString();
  const run = touchFn
    ? () => Promise.resolve(touchFn(keyId, nowIso))
    : () => Promise.resolve(supabase.from('api_keys').update({ last_used_at: nowIso }).eq('id', keyId)).then(() => undefined);

  void run().catch((err: unknown) => {
    console.warn('Failed to update api_key last_used_at:', (err as Error)?.message || err);
  });
}

function cloneAuthResult(res: ApiKeyAuthResult): ApiKeyAuthResult {
  return { user: { ...res.user }, apiKey: { ...res.apiKey } };
}

/**
 * Validate an incoming raw API Key against the in-memory TTL cache or database.
 * If valid and associated with an approved user, schedules non-blocking last_used_at update.
 */
export async function validateApiKey(rawKey: string, deps?: ValidateApiKeyDeps): Promise<ApiKeyAuthResult | null> {
  if (!rawKey || !rawKey.startsWith('tl_live_')) {
    return null;
  }

  const keyHash = hashApiKey(rawKey);
  const cached = apiKeyAuthCache.get(keyHash);
  if (cached) {
    scheduleLastUsedTouch(cached.apiKey.id, deps?.touchLastUsed);
    return cloneAuthResult(cached);
  }

  let keyRecord: ApiKeyRow | null = null;
  if (deps?.fetchKeyRecord) {
    keyRecord = await deps.fetchKeyRecord(keyHash);
  } else {
    const { data, error } = await supabase
      .from('api_keys')
      .select('*')
      .eq('key_hash', keyHash)
      .eq('status', 'active')
      .single();
    if (!error && data) keyRecord = data as ApiKeyRow;
  }
  if (!keyRecord || keyRecord.status !== 'active') return null;

  let userRow: ApiKeyUserRow | null = null;
  if (deps?.fetchUserRow) {
    userRow = await deps.fetchUserRow(keyRecord.user_id);
  } else {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', keyRecord.user_id)
      .single();
    if (!error && data) userRow = data as ApiKeyUserRow;
  }
  if (!userRow || userRow.status !== 'approved') return null;

  const authResult: ApiKeyAuthResult = {
    user: {
      id: userRow.id,
      username: userRow.username,
      email: userRow.email,
      passwordHash: userRow.password_hash,
      role: userRow.role as 'admin' | 'user',
      status: userRow.status as 'pending' | 'approved' | 'rejected',
      createdAt: userRow.created_at
    },
    apiKey: rowToRecord(keyRecord)
  };

  apiKeyAuthCache.set(keyHash, cloneAuthResult(authResult));
  scheduleLastUsedTouch(authResult.apiKey.id, deps?.touchLastUsed);
  return authResult;
}
