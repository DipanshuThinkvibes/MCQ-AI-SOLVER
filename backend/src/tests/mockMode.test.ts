import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/env.js';
import { createAiProviders } from '../providers/ai/registry.js';
import { AnalysisService } from '../services/AnalysisService.js';
import { AnswerConsensusService } from '../services/AnswerConsensusService.js';
import type { MockScenario } from '../schemas/mcq.schema.js';
import { multiQuestion, sampleQuestion } from './helpers.js';

const svc = new AnalysisService(
  createAiProviders(loadConfig({ MOCK_AI_ENABLED: 'true' }), { mockDelayScale: 0.01 }),
  new AnswerConsensusService(),
  500,
);
const run = (s: MockScenario, q = sampleQuestion) => svc.analyze(q, { mockScenario: s });
const statuses = (r: Awaited<ReturnType<typeof run>>) => Object.fromEntries(r.results.map((x) => [x.provider, x.status]));

describe('mock mode', () => {
  it('flags results as mock (Demo Mode)', async () => {
    const r = await run('unanimous');
    expect(svc.isMock).toBe(true);
    expect(r.mock).toBe(true);
    expect(r.results.every((x) => x.mock && x.model?.startsWith('mock-'))).toBe(true);
  });

  it('simulates unanimous agreement', async () => {
    const r = await run('unanimous');
    expect(r.consensus.category).toBe('strong');
    expect(r.consensus.modelAgreementPercent).toBe(100);
    expect(r.consensus.recommended?.key).toBe('B');
  });

  it('simulates majority agreement including a repaired response', async () => {
    const r = await run('majority');
    expect(r.consensus.weightedConsensusPercent).toBe(75);
    expect(r.results.find((x) => x.provider === 'claude')?.repaired).toBe(true);
  });

  it('simulates tied answers', async () => {
    const r = await run('tie');
    expect(r.consensus.isTie).toBe(true);
    expect(r.consensus.recommended).toBeNull();
  });

  it('simulates provider failures and malformed output', async () => {
    const r = await run('failures');
    expect(statuses(r)).toEqual({ openai: 'completed', gemini: 'completed', claude: 'failed', deepseek: 'malformed' });
    expect(r.consensus.category).toBe('moderate');
  });

  it('simulates provider timeouts', async () => {
    const r = await run('timeout');
    expect(statuses(r).deepseek).toBe('timed_out');
    expect(r.consensus.category).toBe('moderate');
  });

  it('simulates every provider failing', async () => {
    const r = await run('all_fail');
    expect(r.results.every((x) => x.status !== 'completed')).toBe(true);
    expect(r.consensus.category).toBe('insufficient');
  });

  it('handles multiple-answer questions', async () => {
    const r = await run('unanimous', multiQuestion);
    expect(r.consensus.recommended?.options.length).toBe(2);
  });

  it('verification pass converges after a tie', async () => {
    const r = await svc.verify(sampleQuestion, [
      { options: ['B'], explanations: ['x'] },
      { options: ['C'], explanations: ['y'] },
    ], { mockScenario: 'tie' });
    expect(r.consensus.category).toBe('strong');
    expect(r.consensus.recommended?.key).toBe('B');
  });
});
