import { Router, type RequestHandler } from 'express';
import type { ApiController } from '../controllers/ApiController.js';

export function createApiRouter(controller: ApiController, deps: { upload: RequestHandler; auth: RequestHandler }) {
  const router = Router();
  router.get('/health', controller.health);

  // Everything below is protected when API_ACCESS_TOKEN is set.
  router.use(deps.auth);
  router.get('/providers', controller.providers);
  router.post('/ocr', deps.upload, controller.ocrUpload);
  router.post('/analyze', controller.analyze);
  router.post('/analyze/:provider', controller.analyzeSingle);
  router.post('/consensus', controller.consensus);
  router.post('/verify', controller.verify);
  return router;
}
