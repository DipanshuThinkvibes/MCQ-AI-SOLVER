import { networkInterfaces } from 'node:os';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { logger } from './utils/logger.js';

const config = loadConfig();
logger.setLevel(config.LOG_LEVEL);
const app = createApp(config);

function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((n): n is NonNullable<typeof n> => !!n && n.family === 'IPv4' && !n.internal)
    .map((n) => n.address);
}

const server = app.listen(config.PORT, config.HOST, () => {
  logger.info(`MCQ AI Solver backend listening on http://${config.HOST}:${config.PORT}`);
  for (const ip of lanAddresses()) logger.info(`Phone URL candidate: http://${ip}:${config.PORT}`);
  logger.info(config.MOCK_AI_ENABLED ? 'MOCK_AI_ENABLED=true: AI answers are simulated (Demo Mode)' : 'Live AI providers enabled');
  logger.info(`OCR provider: ${config.OCR_PROVIDER}${config.OCR_PROVIDER === 'mock' ? ' (Demo: returns sample questions, image is not read)' : ''}`);
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
