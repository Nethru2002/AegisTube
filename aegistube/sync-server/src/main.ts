import Fastify from 'fastify';
import cors from '@fastify/cors';

interface UserProfileSync {
  client_id: string;
  settings_json: string;
  updated_at: number;
}

const profiles = new Map<string, UserProfileSync>();

async function startServer() {
  const fastify = Fastify({ logger: true });

  await fastify.register(cors, {
    origin: true
  });

  fastify.get('/health', async () => {
    return { status: 'ok' };
  });

  fastify.post<{ Body: UserProfileSync }>('/sync/push', async (request, reply) => {
    const payload = request.body;
    if (!payload.client_id) {
      return reply.code(400).send({ error: 'Missing client_id' });
    }
    profiles.set(payload.client_id, payload);
    return reply.code(201).send({ status: 'saved' });
  });

  fastify.get<{ Querystring: { client_id?: string } }>('/sync/pull', async (request, reply) => {
    const clientId = request.query.client_id;
    if (!clientId) {
      return reply.code(400).send({ error: 'Missing client_id query param' });
    }
    const profile = profiles.get(clientId);
    if (!profile) {
      return reply.code(404).send({ error: 'Profile not found' });
    }
    return profile;
  });

  try {
    await fastify.listen({ port: 8080, host: '0.0.0.0' });
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
}

void startServer();