import type { Request, Response } from 'express';
import type { AppConfig } from '../config/env.js';
import {
  AnalyzeRequestSchema,
  ConsensusRequestSchema,
  OcrRequestFieldsSchema,
  ProviderIdSchema,
  SingleProviderRequestSchema,
  VerifyRequestSchema,
} from '../schemas/mcq.schema.js';
import type { AnalysisService } from '../services/AnalysisService.js';
import { DEFAULT_WEIGHTS } from '../services/AnswerConsensusService.js';
import type { OcrService } from '../services/OcrService.js';
import { ApiError } from '../utils/errors.js';
import { assertImageSignature, deleteTempFile } from '../middleware/upload.js';
import { logger } from '../utils/logger.js';

const startedAt = Date.now();

export class ApiController {
  constructor(
    private readonly config: AppConfig,
    private readonly analysis: AnalysisService,
    private readonly ocr: OcrService,
  ) {}

  health = (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'mcq-ai-solver-backend',
      mockAi: this.analysis.isMock,
      ocrProvider: this.ocr.defaultProviderId,
      mockOcr: this.ocr.defaultIsMock,
      authRequired: !!this.config.API_ACCESS_TOKEN,
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      time: new Date().toISOString(),
    });
  };

  providers = (_req: Request, res: Response) => {
    res.json({
      mock: this.analysis.isMock,
      providers: this.analysis.listProviders(),
      ocrProviders: this.ocr.listProviders(),
      defaults: { weights: DEFAULT_WEIGHTS, timeoutMs: this.config.AI_REQUEST_TIMEOUT_MS },
    });
  };

  ocrUpload = async (req: Request, res: Response) => {
    const file = req.file;
    const requestId = res.locals.requestId as string | undefined;
    // Metadata only: never the image bytes.
    logger.info('ocr upload received', {
      requestId,
      contentType: (req.header('content-type') ?? '').split(';')[0],
      contentLength: req.header('content-length') ?? null,
      hasFile: !!file,
      field: file?.fieldname ?? null,
      fileMime: file?.mimetype ?? null,
      fileBytes: file?.size ?? null,
      bodyFields: Object.keys(req.body ?? {}),
    });
    try {
      if (!file) {
        throw new ApiError(
          400,
          'IMAGE_REQUIRED',
          `No image received. Send multipart/form-data with the file in field "image" (got content-type "${(req.header('content-type') ?? 'none').split(';')[0]}").`,
        );
      }
      if (file.size === 0) throw new ApiError(400, 'EMPTY_IMAGE', 'The uploaded image is empty (0 bytes).');
      const mimeType = await assertImageSignature(file.path);
      const { provider } = OcrRequestFieldsSchema.parse(req.body ?? {});
      const result = await this.ocr.extract({ filePath: file.path, mimeType }, provider, requestId);
      res.json(result);
    } finally {
      // Temporary uploads are always removed, including on errors.
      await deleteTempFile(file?.path);
    }
  };

  analyze = async (req: Request, res: Response) => {
    const body = AnalyzeRequestSchema.parse(req.body);
    const result = await this.analysis.analyze(body.question, body);
    res.json(result);
  };

  analyzeSingle = async (req: Request, res: Response) => {
    const providerId = ProviderIdSchema.safeParse(req.params.provider);
    if (!providerId.success) throw new ApiError(404, 'UNKNOWN_PROVIDER', `Unknown provider "${String(req.params.provider)}"`);
    const body = SingleProviderRequestSchema.parse(req.body);
    const result = await this.analysis.runProvider(this.analysis.getProvider(providerId.data), body.question, body);
    res.json(result);
  };

  consensus = (req: Request, res: Response) => {
    const body = ConsensusRequestSchema.parse(req.body);
    res.json(this.analysis.buildResult(body.question, body.results, body.weights));
  };

  verify = async (req: Request, res: Response) => {
    const body = VerifyRequestSchema.parse(req.body);
    const result = await this.analysis.verify(body.question, body.candidates, body);
    res.json(result);
  };
}
