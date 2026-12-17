import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config/env.js';
import { ApiController } from './controllers/ApiController.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createRateLimiter } from './middleware/rateLimiter.js';
import { requestContext } from './middleware/requestContext.js';
import { createImageUpload } from './middleware/upload.js';
import { createAiProviders } from './providers/ai/registry.js';
import { GeminiVisionOcrProvider } from './providers/ocr/GeminiVisionOcrProvider.js';
import { GoogleVisionOcrProvider } from './providers/ocr/GoogleVisionOcrProvider.js';
import { MockOcrProvider } from './providers/ocr/MockOcrProvider.js';
import { PythonOcrProvider } from './providers/ocr/PythonOcrProvider.js';
import { createApiRouter } from './routes/api.routes.js';
import { AnalysisService } from './services/AnalysisService.js';
import { AnswerConsensusService } from './services/AnswerConsensusService.js';
import { OcrService } from './services/OcrService.js';
import { GeminiTextStructurer } from './services/GeminiTextStructurer.js';
import { VoiceService, createAudioUpload } from './services/VoiceService.js';

export interface AppOverrides {
  analysisService?: AnalysisService;
  ocrService?: OcrService;
  mockDelayScale?: number;
  mockOcrDelayMs?: number;
}

export function buildServices(config: AppConfig, overrides: AppOverrides = {}) {
  const analysisService =
    overrides.analysisService ??
    new AnalysisService(
      createAiProviders(config, { mockDelayScale: overrides.mockDelayScale }),
      new AnswerConsensusService(),
      config.AI_REQUEST_TIMEOUT_MS,
    );
  const ocrService =
    overrides.ocrService ??
    new OcrService(
      {
        mock: new MockOcrProvider(overrides.mockOcrDelayMs ?? 900),
        'google-vision': new GoogleVisionOcrProvider(config.GOOGLE_APPLICATION_CREDENTIALS),
        'gemini-vision': new GeminiVisionOcrProvider(config.GEMINI_API_KEY, config.GEMINI_OCR_MODEL ?? config.GEMINI_MODEL),
        python: new PythonOcrProvider(config.PYTHON_OCR_URL, config.PYTHON_OCR_TOKEN),
      },
      config.OCR_PROVIDER,
      config.OCR_TIMEOUT_MS,
      new GeminiTextStructurer(config.GEMINI_API_KEY, config.GEMINI_FALLBACK_MODEL ?? config.GEMINI_MODEL),
    );
  return { analysisService, ocrService };
}

export function createApp(config: AppConfig, overrides: AppOverrides = {}) {
  const { analysisService, ocrService } = buildServices(config, overrides);
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  const origins = config.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
  app.use(cors({ origin: origins.includes('*') ? true : origins, methods: ['GET', 'POST'], maxAge: 600 }));
  app.use(requestContext);
  app.use(express.json({ limit: '200kb' }));
  app.use('/api', createRateLimiter(config.RATE_LIMIT_WINDOW_MS, config.RATE_LIMIT_MAX));

  const controller = new ApiController(config, analysisService, ocrService);
  const voice = new VoiceService(config.GEMINI_API_KEY, config.GEMINI_MODEL);
  app.use(
    '/api',
    createApiRouter(controller, {
      upload: createImageUpload(config.MAX_UPLOAD_MB),
      auth: createAuthMiddleware(config.API_ACCESS_TOKEN),
      voice: { upload: createAudioUpload(config.MAX_UPLOAD_MB), handler: voice.handler },
    }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
