import { existsSync, readdirSync } from 'node:fs';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config/env.js';
import { UPLOAD_DIR } from '../middleware/upload.js';
import { sampleQuestion } from './helpers.js';

const baseEnv = { MOCK_AI_ENABLED: 'true', OCR_PROVIDER: 'mock', AI_REQUEST_TIMEOUT_MS: '2000' };
const app = createApp(loadConfig(baseEnv), { mockDelayScale: 0.01, mockOcrDelayMs: 5 });

// Smallest valid PNG header + payload
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('REST API', () => {
  it('GET /api/health reports demo mode', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', mockAi: true, mockOcr: true });
  });

  it('GET /api/providers never exposes API keys', async () => {
    const withKey = createApp(loadConfig({ ...baseEnv, MOCK_AI_ENABLED: 'false', OPENAI_API_KEY: 'sk-secret-abcdefghijkl', OPENAI_MODEL: 'some-model' }));
    const res = await request(withKey).get('/api/providers').expect(200);
    expect(JSON.stringify(res.body)).not.toContain('sk-secret');
    const openai = res.body.providers.find((p: { id: string }) => p.id === 'openai');
    expect(openai).toMatchObject({ configured: true, mock: false, model: 'some-model' });
    expect(res.body.providers.find((p: { id: string }) => p.id === 'gemini').configured).toBe(false);
  });

  it('POST /api/analyze returns results and consensus', async () => {
    const res = await request(app).post('/api/analyze').send({ question: sampleQuestion, mockScenario: 'unanimous' }).expect(200);
    expect(res.body.results).toHaveLength(4);
    expect(res.body.consensus.recommended.key).toBe('B');
    expect(res.body.mock).toBe(true);
  });

  it('POST /api/analyze validates input with structured errors', async () => {
    const res = await request(app).post('/api/analyze').send({ question: { question: 'Hi', options: [{ label: 'A', text: 'x' }] } }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.error.details)).toBe(true);
  });

  it('rejects duplicate option labels', async () => {
    const q = { ...sampleQuestion, options: [{ label: 'A', text: 'x' }, { label: 'a', text: 'y' }] };
    await request(app).post('/api/analyze').send({ question: q }).expect(400);
  });

  it('POST /api/analyze/:provider runs a single provider', async () => {
    const res = await request(app).post('/api/analyze/claude').send({ question: sampleQuestion, mockScenario: 'unanimous' }).expect(200);
    expect(res.body).toMatchObject({ provider: 'claude', status: 'completed' });
    await request(app).post('/api/analyze/unknown').send({ question: sampleQuestion }).expect(404);
  });

  it('POST /api/consensus recomputes consensus from results', async () => {
    const single = await request(app).post('/api/analyze').send({ question: sampleQuestion, mockScenario: 'tie' });
    const res = await request(app).post('/api/consensus').send({ question: sampleQuestion, results: single.body.results }).expect(200);
    expect(res.body.consensus.isTie).toBe(true);
  });

  it('POST /api/verify requires at least two candidates', async () => {
    await request(app).post('/api/verify').send({ question: sampleQuestion, candidates: [{ options: ['B'] }] }).expect(400);
    const res = await request(app)
      .post('/api/verify')
      .send({ question: sampleQuestion, candidates: [{ options: ['B'], explanations: [] }, { options: ['C'], explanations: [] }], mockScenario: 'tie' })
      .expect(200);
    expect(res.body.consensus.recommended.key).toBe('B');
  });

  it('POST /api/ocr extracts a question and deletes the temporary upload', async () => {
    const before = existsSync(UPLOAD_DIR) ? readdirSync(UPLOAD_DIR).length : 0;
    const res = await request(app).post('/api/ocr').attach('image', PNG, { filename: 'q.png', contentType: 'image/png' }).expect(200);
    expect(res.body.mock).toBe(true);
    expect(res.body.parsed.options.length).toBeGreaterThanOrEqual(2);
    expect(readdirSync(UPLOAD_DIR).length).toBe(before);
  });

  it('POST /api/ocr rejects non-image files and missing images', async () => {
    await request(app).post('/api/ocr').attach('image', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' }).expect(415);
    const spoofed = await request(app).post('/api/ocr').attach('image', Buffer.from('not really a png'), { filename: 'a.png', contentType: 'image/png' }).expect(415);
    expect(spoofed.body.error.code).toBe('INVALID_IMAGE');
    await request(app).post('/api/ocr').expect(400);
  });

  it('POST /api/ocr enforces the upload size limit', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(1024 * 1024 + 10)]);
    const small = createApp(loadConfig({ ...baseEnv, MAX_UPLOAD_MB: '1' }), { mockOcrDelayMs: 1 });
    const res = await request(small).post('/api/ocr').attach('image', big, { filename: 'q.png', contentType: 'image/png' }).expect(413);
    expect(res.body.error.code).toBe('FILE_TOO_LARGE');
  });

  it('returns 503 when Google Vision is requested without credentials', async () => {
    const res = await request(app).post('/api/ocr').field('provider', 'google-vision').attach('image', PNG, { filename: 'q.png', contentType: 'image/png' }).expect(503);
    expect(res.body.error.code).toBe('OCR_PROVIDER_NOT_CONFIGURED');
  });

  it('enforces the optional access token', async () => {
    const secured = createApp(loadConfig({ ...baseEnv, API_ACCESS_TOKEN: 'letmein' }));
    await request(secured).get('/api/health').expect(200);
    await request(secured).get('/api/providers').expect(401);
    await request(secured).get('/api/providers').set('Authorization', 'Bearer letmein').expect(200);
  });

  it('rate limits excessive requests', async () => {
    const limited = createApp(loadConfig({ ...baseEnv, RATE_LIMIT_MAX: '2' }));
    await request(limited).get('/api/health').expect(200);
    await request(limited).get('/api/health').expect(200);
    const res = await request(limited).get('/api/health').expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });

  it('returns structured 404s', async () => {
    const res = await request(app).get('/api/nope').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
