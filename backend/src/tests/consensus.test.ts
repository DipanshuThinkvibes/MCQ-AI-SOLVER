import { describe, expect, it } from 'vitest';
import { AnswerConsensusService } from '../services/AnswerConsensusService.js';
import { completed, failed, multiQuestion, sampleQuestion } from './helpers.js';

const svc = new AnswerConsensusService();

describe('AnswerConsensusService', () => {
  it('unanimous agreement is strong with 100% consensus', () => {
    const r = svc.compute(sampleQuestion, [
      completed('openai', ['B']), completed('gemini', ['B']), completed('claude', ['B']), completed('deepseek', ['B']),
    ]);
    expect(r.category).toBe('strong');
    expect(r.recommended?.key).toBe('B');
    expect(r.weightedConsensusPercent).toBe(100);
    expect(r.modelAgreementPercent).toBe(100);
    expect(r.validResponses).toBe(4);
    expect(r.hasDisagreement).toBe(false);
    expect(r.isUncertain).toBe(false);
  });

  it('3 of 4 majority is strong agreement (75%) with a disagreement warning', () => {
    const r = svc.compute(sampleQuestion, [
      completed('openai', ['B']), completed('gemini', ['B']), completed('claude', ['B']), completed('deepseek', ['A']),
    ]);
    expect(r.category).toBe('strong');
    expect(r.weightedConsensusPercent).toBe(75);
    expect(r.recommended?.providers).toEqual(['openai', 'gemini', 'claude']);
    expect(r.hasDisagreement).toBe(true);
    expect(r.groups.map((g) => g.key)).toEqual(['B', 'A']);
  });

  it('2 of 3 majority is moderate agreement', () => {
    const r = svc.compute(sampleQuestion, [completed('openai', ['B']), completed('gemini', ['B']), completed('claude', ['C']), failed('deepseek')]);
    expect(r.category).toBe('moderate');
    expect(r.weightedConsensusPercent).toBeCloseTo(66.7, 1);
    expect(r.recommended?.key).toBe('B');
  });

  it('weighted score uses configured weights', () => {
    const results = [completed('openai', ['A']), completed('gemini', ['B']), completed('claude', ['B']), completed('deepseek', ['A'])];
    const r = svc.compute(sampleQuestion, results, { openai: 3 });
    expect(r.recommended?.key).toBe('A');
    expect(r.groups[0]!.weightedScore).toBe(4);
    expect(r.totalEligibleWeight).toBe(6);
    expect(r.weightedConsensusPercent).toBeCloseTo(66.7, 1);
    expect(r.modelAgreementPercent).toBe(50);
  });

  it('a tie never silently selects a winner', () => {
    const r = svc.compute(sampleQuestion, [
      completed('openai', ['B']), completed('gemini', ['A']), completed('claude', ['B']), completed('deepseek', ['A']),
    ]);
    expect(r.isTie).toBe(true);
    expect(r.category).toBe('low');
    expect(r.recommended).toBeNull();
    expect(r.isUncertain).toBe(true);
    expect(r.groups).toHaveLength(2);
    expect(r.summary).toMatch(/tied/);
  });

  it('no majority (split three ways) gives low agreement and no recommendation', () => {
    const r = svc.compute(sampleQuestion, [completed('openai', ['A']), completed('gemini', ['B']), completed('claude', ['C']), completed('deepseek', ['C'])]);
    expect(r.weightedConsensusPercent).toBe(50);
    expect(r.category).toBe('low');
    expect(r.recommended).toBeNull();
    expect(r.leading?.key).toBe('C');
  });

  it('compares multiple-answer questions as normalized sets', () => {
    const r = svc.compute(multiQuestion, [
      completed('openai', ['A', 'C']), completed('gemini', ['C', 'A']), completed('claude', ['a', 'c']), completed('deepseek', ['A']),
    ]);
    expect(r.recommended?.key).toBe('A,C');
    expect(r.recommended?.voteCount).toBe(3);
    expect(r.recommended?.answerText).toBe('2; 13');
  });

  it('excludes failed, timed-out, malformed and abstaining responses from votes', () => {
    const r = svc.compute(sampleQuestion, [
      completed('openai', ['B']),
      failed('gemini', 'timed_out'),
      failed('claude', 'malformed'),
      completed('deepseek', [], { isAmbiguous: true }),
    ]);
    expect(r.validResponses).toBe(1);
    expect(r.category).toBe('insufficient');
    expect(r.recommended).toBeNull();
    expect(r.leading?.key).toBe('B');
  });

  it('all providers failing yields insufficient evidence', () => {
    const r = svc.compute(sampleQuestion, [failed('openai'), failed('gemini'), failed('claude', 'timed_out'), failed('deepseek', 'not_configured')]);
    expect(r.category).toBe('insufficient');
    expect(r.validResponses).toBe(0);
    expect(r.recommended).toBeNull();
    expect(r.leading).toBeNull();
    expect(r.weightedConsensusPercent).toBe(0);
  });

  it('providers with zero weight do not vote', () => {
    const r = svc.compute(sampleQuestion, [completed('openai', ['A']), completed('gemini', ['B']), completed('claude', ['B'])], { openai: 0 });
    expect(r.validResponses).toBe(2);
    expect(r.weightedConsensusPercent).toBe(100);
    expect(r.category).toBe('moderate');
  });

  it('never claims guaranteed accuracy', () => {
    const r = svc.compute(sampleQuestion, [completed('openai', ['B']), completed('gemini', ['B']), completed('claude', ['B'])]);
    expect(r.summary).toMatch(/not guaranteed accuracy/);
  });
});
