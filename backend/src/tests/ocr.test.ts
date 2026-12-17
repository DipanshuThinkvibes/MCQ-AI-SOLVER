import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config/env.js';
import { GeminiVisionOcrProvider } from '../providers/ocr/GeminiVisionOcrProvider.js';
import { GoogleVisionOcrProvider } from '../providers/ocr/GoogleVisionOcrProvider.js';
import { MockOcrProvider } from '../providers/ocr/MockOcrProvider.js';
import { PythonOcrProvider } from '../providers/ocr/PythonOcrProvider.js';
import { OcrService } from '../services/OcrService.js';
import { parseMcqDocument } from '../services/ocrParser.js';
import { ApiError } from '../utils/errors.js';
import { sleep } from '../utils/timeout.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const tmpPng = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ocr-test-'));
  const p = path.join(dir, 'q.png');
  writeFileSync(p, PNG);
  return p;
};

const gemini = (reply: string | ((signal: AbortSignal) => Promise<string>)) =>
  new GeminiVisionOcrProvider('fake-key', 'fake-vision-model', async ({ signal }) => (typeof reply === 'string' ? reply : reply(signal)));

const service = (g: GeminiVisionOcrProvider, timeoutMs = 2000) =>
  new OcrService(
    { mock: new MockOcrProvider(1), 'google-vision': new GoogleVisionOcrProvider(undefined), 'gemini-vision': g, python: new PythonOcrProvider(undefined) },
    'gemini-vision',
    timeoutMs,
  );

describe('multi-question OCR parsing', () => {
  it('splits numbered questions with lettered options', () => {
    const qs = parseMcqDocument('1. First question?\nA) a\nB) b\n2. Second question?\nA) c\nB) d\nC) e');
    expect(qs).toHaveLength(2);
    expect(qs[0]!.question).toBe('First question?');
    expect(qs[1]!.options.map((o) => o.text)).toEqual(['c', 'd', 'e']);
  });

  it('splits on explicit "Question N" prefixes', () => {
    const qs = parseMcqDocument('Question 1: Alpha?\nA. x\nB. y\nQuestion 2: Beta?\nA. z\nB. w');
    expect(qs.map((q) => q.question)).toEqual(['Alpha?', 'Beta?']);
  });

  it('keeps numeric options inside one question', () => {
    const qs = parseMcqDocument('Choose the largest number\n1) 10\n2) 20\n3) 30');
    expect(qs).toHaveLength(1);
    expect(qs[0]!.options).toHaveLength(3);
  });
});

describe('Gemini Vision OCR provider', () => {
  it('returns structured questions from the model', async () => {
    const reply = JSON.stringify({
      rawText: 'Q1 ...',
      questions: [
        { number: '1', question: 'Capital of France?', options: [{ label: 'a', text: 'Paris' }, { label: 'b', text: 'Rome' }], multipleAnswer: false, unreadable: false },
        { number: '2', question: 'Pick primes', options: [{ label: '1', text: '2' }, { label: '2', text: '4' }, { label: '3', text: '5' }], multipleAnswer: true, unreadable: false },
      ],
    });
    const res = await service(gemini(reply)).extract({ filePath: tmpPng(), mimeType: 'image/png' });
    expect(res.mock).toBe(false);
    expect(res.provider).toBe('gemini-vision');
    expect(res.questions).toHaveLength(2);
    expect(res.questions[0]!.options.map((o) => o.label)).toEqual(['A', 'B']);
    expect(res.questions[1]!.options.map((o) => o.label)).toEqual(['A', 'B', 'C']);
    expect(res.questions[1]!.multipleAnswer).toBe(true);
    expect(res.parsed).toEqual(res.questions[0]);
  });

  it('flags unreadable text instead of inventing it', async () => {
    const reply = JSON.stringify({
      rawText: 'x',
      questions: [{ question: 'What is the [unreadable] of a cell?', options: [{ label: 'A', text: 'Nucleus' }, { label: 'B', text: 'Wall' }], unreadable: true }],
    });
    const res = await service(gemini(reply)).extract({ filePath: tmpPng(), mimeType: 'image/png' });
    expect(res.questions[0]!.question).toContain('[unreadable]');
    expect(res.questions[0]!.warnings.join(' ')).toMatch(/could not be read/);
  });

  it('reports a provider failure with its reason and never falls back to mock', async () => {
    const failing = new GeminiVisionOcrProvider('k', 'm', async () => {
      throw Object.assign(new Error('Resource has been exhausted (quota)'), { status: 429 });
    });
    const err = await service(failing).extract({ filePath: tmpPng(), mimeType: 'image/png' }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(502);
    expect(err.message).toMatch(/Gemini Vision OCR failed.*quota/);
  });

  it('rejects malformed model output', async () => {
    const err = await service(gemini('I cannot do that')).extract({ filePath: tmpPng(), mimeType: 'image/png' }).catch((e) => e);
    expect(err.code).toBe('OCR_FAILED');
  });

  it('returns 422 when the image has no MCQ', async () => {
    const err = await service(gemini('{"rawText":"","questions":[]}')).extract({ filePath: tmpPng(), mimeType: 'image/png' }).catch((e) => e);
    expect(err.code).toBe('OCR_NO_TEXT');
  });

  it('times out slow OCR calls', async () => {
    const slow = gemini((signal) => sleep(10_000, signal).then(() => '{}'));
    const err = await service(slow, 100).extract({ filePath: tmpPng(), mimeType: 'image/png' }).catch((e) => e);
    expect(err.code).toBe('OCR_TIMEOUT');
  });

  it('reports missing configuration', () => {
    const p = new GeminiVisionOcrProvider(undefined, undefined);
    expect(p.isConfigured()).toBe(false);
    expect(p.configurationHint()).toMatch(/GEMINI_API_KEY/);
  });
});

describe('POST /api/ocr upload handling', () => {
  const app = createApp(loadConfig({ MOCK_AI_ENABLED: 'true', OCR_PROVIDER: 'mock' }), { mockOcrDelayMs: 1 });

  it('accepts a generic application/octet-stream part when the bytes are a real image', async () => {
    const res = await request(app).post('/api/ocr').attach('image', PNG, { filename: 'q', contentType: 'application/octet-stream' }).expect(200);
    expect(res.body.questions.length).toBeGreaterThanOrEqual(1);
    expect(res.body.mock).toBe(true);
    expect(res.body.providerLabel).toMatch(/Mock/);
  });

  it('accepts an image part with no content type (busboy reports text/plain), as sent by expo/fetch', async () => {
    await request(app).post('/api/ocr').attach('image', PNG, { filename: 'photo.jpg', contentType: 'text/plain' }).expect(200);
    const bad = await request(app).post('/api/ocr').attach('image', Buffer.from('not an image'), { filename: 'photo.jpg', contentType: 'text/plain' }).expect(415);
    expect(bad.body.error.code).toBe('INVALID_IMAGE');
  });

  it('explains a wrong field name', async () => {
    const res = await request(app).post('/api/ocr').attach('file', PNG, { filename: 'q.png', contentType: 'image/png' }).expect(400);
    expect(res.body.error.message).toMatch(/field named "image"/);
  });

  it('health reports real OCR when gemini-vision is the default', async () => {
    const real = createApp(loadConfig({ OCR_PROVIDER: 'gemini-vision', GEMINI_API_KEY: 'AIzaFAKEFAKEFAKEFAKEFAKEFAKE', GEMINI_MODEL: 'm' }));
    const res = await request(real).get('/api/health').expect(200);
    expect(res.body).toMatchObject({ ocrProvider: 'gemini-vision', mockOcr: false });
    const prov = await request(real).get('/api/providers').expect(200);
    expect(JSON.stringify(prov.body)).not.toContain('AIzaFAKE');
  });

  it('returns 503 for gemini-vision without a key', async () => {
    const res = await request(app).post('/api/ocr').field('provider', 'gemini-vision').attach('image', PNG, { filename: 'q.png', contentType: 'image/png' }).expect(503);
    expect(res.body.error.message).toMatch(/GEMINI_API_KEY/);
  });
});
