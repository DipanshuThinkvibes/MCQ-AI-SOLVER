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
      mockOcr: this.ocr.defaultProviderId === 'mock',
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
    try {
      if (!file) throw new ApiError(400, 'IMAGE_REQUIRED', 'Send the image as multipart/form-data field "image".');
      await assertImageSignature(file.path);
      const { provider } = OcrRequestFieldsSchema.parse(req.body ?? {});
      const result = await this.ocr.extract(file.path, provider);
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
