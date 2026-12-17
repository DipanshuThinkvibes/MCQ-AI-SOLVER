import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GeminiVisionOcrProvider } from '../providers/ocr/GeminiVisionOcrProvider.js';
import { GoogleVisionOcrProvider } from '../providers/ocr/GoogleVisionOcrProvider.js';
import { MockOcrProvider } from '../providers/ocr/MockOcrProvider.js';
import { PythonOcrProvider } from '../providers/ocr/PythonOcrProvider.js';
import { OcrService } from '../services/OcrService.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const file = () => {
  const p = path.join(mkdtempSync(path.join(tmpdir(), 'py-ocr-')), 'q.png');
  writeFileSync(p, PNG);
  return p;
};

let server: Server;
let url = '';
let lastRequest = { contentType: '', bytes: 0 };
let reply: { status: number; body: unknown } = { status: 200, body: {} };

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      lastRequest = { contentType: req.headers['content-type'] ?? '', bytes: Buffer.concat(chunks).length };
      res.writeHead(reply.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

const svc = (baseUrl: string) =>
  new OcrService(
    {
      mock: new MockOcrProvider(1),
      'google-vision': new GoogleVisionOcrProvider(undefined),
      'gemini-vision': new GeminiVisionOcrProvider(undefined, undefined),
      python: new PythonOcrProvider(baseUrl),
    },
    'python',
  );

describe('Python OCR provider', () => {
  it('sends the image as multipart and maps the questions', async () => {
    reply = {
      status: 200,
      body: {
        rawText: '1 How does ReAct help?\nA It gives a role\nB It reduces hallucinations',
        questions: [
          {
            question: 'How does ReAct help?',
            options: [
              { label: 'A', text: 'It gives a role' },
              { label: 'B', text: 'It reduces hallucinations' },
            ],
            multipleAnswer: false,
            parseConfidence: 1,
            warnings: [],
          },
        ],
      },
    };
    const res = await svc(url).extract({ filePath: file(), mimeType: 'image/png' });
    expect(lastRequest.contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(lastRequest.bytes).toBeGreaterThan(PNG.length);
    expect(res).toMatchObject({ provider: 'python', mock: false, providerLabel: 'Python OCR (free, offline)' });
    expect(res.questions[0]!.options[1]!.text).toBe('It reduces hallucinations');
  });

  it('passes through the service error message', async () => {
    reply = { status: 415, body: { error: { code: 'INVALID_IMAGE', message: 'The file is not a JPEG, PNG, WebP or BMP image.' } } };
    const err = await svc(url).extract({ filePath: file(), mimeType: 'image/png' }).catch((e) => e);
    expect(err.code).toBe('OCR_FAILED');
    expect(err.message).toMatch(/not a JPEG/);
  });

  it('explains how to start the service when it is not running (no mock fallback)', async () => {
    const err = await svc('http://127.0.0.1:1').extract({ filePath: file(), mimeType: 'image/png' }).catch((e) => e);
    expect(err.code).toBe('OCR_FAILED');
    expect(err.message).toMatch(/not reachable at http:\/\/127\.0\.0\.1:1.*python app\.py/);
  });

  it('returns 422 when the image has no text', async () => {
    reply = { status: 200, body: { rawText: '', questions: [] } };
    const err = await svc(url).extract({ filePath: file(), mimeType: 'image/png' }).catch((e) => e);
    expect(err.code).toBe('OCR_NO_TEXT');
  });
});
