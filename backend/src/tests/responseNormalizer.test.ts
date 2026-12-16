import { describe, expect, it } from 'vitest';
import { extractJsonObject, normalizeAiResponse, parseAndNormalize, resolveOptionLabel } from '../services/responseNormalizer.js';
import { multiQuestion, sampleQuestion } from './helpers.js';

describe('AI response normalization', () => {
  it('accepts a well-formed response', () => {
    const r = parseAndNormalize(
      JSON.stringify({ selectedOptions: ['B'], answerText: 'Mars', confidence: 92, explanation: ' Iron  oxide. ', isAmbiguous: false }),
      sampleQuestion,
    );
    expect(r).toEqual({
      ok: true,
      answer: { selectedOptions: ['B'], answerText: 'Mars', confidence: 92, explanation: 'Iron oxide.', isAmbiguous: false },
    });
  });

  it('normalizes lowercase letters, decorations and whitespace', () => {
    expect(resolveOptionLabel(' b ', sampleQuestion)).toBe('B');
    expect(resolveOptionLabel('(b)', sampleQuestion)).toBe('B');
    expect(resolveOptionLabel('Option B', sampleQuestion)).toBe('B');
    expect(resolveOptionLabel('B) Mars', sampleQuestion)).toBe('B');
    expect(resolveOptionLabel('  mars ', sampleQuestion)).toBe('B');
  });

  it('extracts JSON from markdown fences and surrounding prose', () => {
    expect(extractJsonObject('Here you go:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJsonObject('Sure! {"a":{"b":"}"}} thanks')).toEqual({ a: { b: '}' } });
  });

  it('coerces string confidence, single-string selections and 0-1 confidence', () => {
    const r = normalizeAiResponse({ selectedOptions: 'c', answerText: 'Jupiter', confidence: '0.7', explanation: 'x', isAmbiguous: 'false' }, sampleQuestion);
    expect(r.ok && r.answer).toMatchObject({ selectedOptions: ['C'], confidence: 70, isAmbiguous: false });
  });

  it('rejects selections that do not exist in the question', () => {
    const r = parseAndNormalize(JSON.stringify({ selectedOptions: ['F'], answerText: '', confidence: 50, explanation: '', isAmbiguous: false }), sampleQuestion);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/not present/);
  });

  it('rejects multiple selections for a single-answer question', () => {
    const r = parseAndNormalize(json(['A', 'B']), sampleQuestion);
    expect(r.ok).toBe(false);
  });

  it('sorts and de-duplicates multiple-answer selections', () => {
    const r = parseAndNormalize(json(['c', 'A', 'a']), multiQuestion);
    expect(r.ok && r.answer.selectedOptions).toEqual(['A', 'C']);
    expect(r.ok && r.answer.answerText).toBe('2; 13');
  });

  it('treats an empty selection as an ambiguous abstention', () => {
    const r = parseAndNormalize(json([]), sampleQuestion);
    expect(r.ok && r.answer).toMatchObject({ selectedOptions: [], isAmbiguous: true });
  });

  it('rejects malformed JSON and schema violations', () => {
    expect(parseAndNormalize('not json at all', sampleQuestion).ok).toBe(false);
    expect(parseAndNormalize('{"selectedOptions": 5}', sampleQuestion).ok).toBe(false);
  });
});

function json(selected: string[]) {
  return JSON.stringify({ selectedOptions: selected, answerText: '', confidence: 80, explanation: 'e', isAmbiguous: false });
}
