import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from './app.js';

interface ErrorResponse {
  success: boolean;
  error: {
    code: string;
    message: string;
  };
}

describe('App Health Endpoints', () => {
  it('GET /health/live returns 200 ok', async () => {
    const res = await request(app).get('/health/live');
    expect(res.status).toBe(200);
    expect((res.body as unknown) as Record<string, unknown>).toEqual({ status: 'ok' });
  });

  it('GET /api/v1 returns 200 with app info', async () => {
    const res = await request(app).get('/api/v1');
    expect(res.status).toBe(200);
    const body = (res.body as unknown) as Record<string, unknown>;
    expect(body).toHaveProperty('name');
    expect(body).toHaveProperty('version');
  });

  it('GET /non-existent-route returns 404 envelope', async () => {
    const res = await request(app).get('/non-existent-route');
    expect(res.status).toBe(404);
    const body = (res.body as unknown) as ErrorResponse;
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('Rejects requests with NoSQL injection keys in query', async () => {
    const res = await request(app).get('/health/live?$where=1');
    expect(res.status).toBe(400);
    const body = (res.body as unknown) as ErrorResponse;
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('INVALID_INPUT');
  });
});
