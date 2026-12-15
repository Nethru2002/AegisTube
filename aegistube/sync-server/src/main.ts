import { createHash, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import Fastify from 'fastify';
import cors from '@fastify/cors';

interface UserProfileSync {
  client_id: string;
  settings_json: string;
  updated_at: number;
}

interface StoredProfileRecord extends UserProfileSync {
  auth_hash: string;
}

const DATA_FILE = resolve(process.cwd(), 'data', 'sync-store.json');
const profiles = new Map<string, StoredProfileRecord>();

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function constantTimeMatch(hexA: string, hexB: string): boolean {
  const bufA = Buffer.from(hexA, 'hex');
  const bufB = Buffer.from(hexB, 'hex');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const match = headerValue.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

async function loadFromDisk(): Promise<void> {
  try {
    const raw = await readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, StoredProfileRecord>;
    for (const [id, record] of Object.entries(parsed)) {
      profiles.set(id, record);
    }
  } catch {
  }
}

async function persistToDisk(): Promise<void> {
  await mkdir(dirname(DATA_FILE), { recursive: true });
  const tempFile = `${DATA_FILE}.tmp`;
  const serialized = JSON.stringify(Object.fromEntries(profiles.entries()));
  await writeFile(tempFile, serialized, 'utf8');
  await rename(tempFile, DATA_FILE);
}

async function startServer() {
  await loadFromDisk();
  const fastify = Fastify({ logger: true, bodyLimit: 524288 });

  await fastify.register(cors, {
    origin: true
  });

  fastify.get('/health', async () => {
    return { status: 'ok', profiles: profiles.size };
  });

  fastify.post<{ Body: UserProfileSync }>('/sync/push', async (request, reply) => {
    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      return reply.code(401).send({ error: 'Missing Authorization Bearer token' });
    }

    const payload = request.body;
    if (!payload.client_id || !/^[a-zA-Z0-9._-]{3,64}$/.test(payload.client_id)) {
      return reply.code(400).send({ error: 'Invalid client_id format' });
    }
    if (!payload.settings_json) {
      return reply.code(400).send({ error: 'Missing encrypted settings_json' });
    }

    const incomingHash = hashToken(token);
    const existing = profiles.get(payload.client_id);

    if (existing) {
      if (!constantTimeMatch(existing.auth_hash, incomingHash)) {
        return reply.code(403).send({ error: 'Authentication mismatch for this Sync ID' });
      }
      if (payload.updated_at < existing.updated_at) {
        return reply.code(409).send({ error: 'Server holds a newer snapshot' });
      }
    }

    profiles.set(payload.client_id, {
      client_id: payload.client_id,
      settings_json: payload.settings_json,
      updated_at: payload.updated_at || Date.now(),
      auth_hash: incomingHash
    });

    await persistToDisk();
    return reply.code(201).send({ status: 'saved' });
  });

  fastify.get<{ Querystring: { client_id?: string } }>('/sync/pull', async (request, reply) => {
    const token = extractBearerToken(request.headers.authorization);
    if (!token) {
      return reply.code(401).send({ error: 'Missing Authorization Bearer token' });
    }

    const clientId = request.query.client_id;
    if (!clientId) {
      return reply.code(400).send({ error: 'Missing client_id query param' });
    }

    const existing = profiles.get(clientId);
    if (!existing) {
      return reply.code(404).send({ error: 'Profile not found' });
    }

    const incomingHash = hashToken(token);
    if (!constantTimeMatch(existing.auth_hash, incomingHash)) {
      return reply.code(403).send({ error: 'Authentication mismatch for this Sync ID' });
    }

    return {
      client_id: existing.client_id,
      settings_json: existing.settings_json,
      updated_at: existing.updated_at
    };
  });

  try {
    await fastify.listen({ port: 8080, host: '0.0.0.0' });
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
}

void startServer();