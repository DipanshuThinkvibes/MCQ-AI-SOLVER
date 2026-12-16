import { describe, expect, it } from 'vitest';
import { parseMcqText } from '../services/ocrParser.js';

describe('OCR response parsing', () => {
  it('parses "A)" style options with a numbered question', () => {
    const r = parseMcqText('Q1. Which planet is the Red Planet?\nA) Venus\nB) Mars\nC) Jupiter\nD) Mercury');
    expect(r.question).toBe('Which planet is the Red Planet?');
    expect(r.options).toEqual([
      { label: 'A', text: 'Venus' },
      { label: 'B', text: 'Mars' },
      { label: 'C', text: 'Jupiter' },
      { label: 'D', text: 'Mercury' },
    ]);
    expect(r.multipleAnswer).toBe(false);
    expect(r.warnings).toHaveLength(0);
  });

  it('parses lowercase "(a)" labels and joins wrapped question lines', () => {
    const r = parseMcqText('Which data structure follows the FIFO\nprinciple?\n(a) Stack\n(b) Queue\n(c) Tree');
    expect(r.question).toBe('Which data structure follows the FIFO principle?');
    expect(r.options.map((o) => o.label)).toEqual(['A', 'B', 'C']);
    expect(r.options[1]!.text).toBe('Queue');
  });

  it('splits inline options on a single line', () => {
    const r = parseMcqText('What is the chemical symbol for gold? A) Ag B) Au C) Gd D) Go');
    expect(r.question).toBe('What is the chemical symbol for gold?');
    expect(r.options.map((o) => `${o.label}:${o.text}`)).toEqual(['A:Ag', 'B:Au', 'C:Gd', 'D:Go']);
  });

  it('supports options beyond D and wrapped option text', () => {
    const r = parseMcqText('Pick one\nA. one\nB. two\nC. three\nD. four\nE. five that wraps\nonto a second line\nF. six');
    expect(r.options).toHaveLength(6);
    expect(r.options[4]!.text).toBe('five that wraps onto a second line');
  });

  it('converts numeric option labels to letters', () => {
    const r = parseMcqText('Choose the largest number\n1) 10\n2) 20\n3) 30');
    expect(r.options.map((o) => o.label)).toEqual(['A', 'B', 'C']);
    expect(r.warnings.some((w) => w.includes('Numeric'))).toBe(true);
  });

  it('detects multiple-answer questions', () => {
    expect(parseMcqText('Select all that apply: which are primes?\nA. 2\nB. 4').multipleAnswer).toBe(true);
    expect(parseMcqText('Choose two correct statements\nA. x\nB. y\nC. z').multipleAnswer).toBe(true);
  });

  it('warns when no options are found', () => {
    const r = parseMcqText('Just a sentence without options');
    expect(r.options).toHaveLength(0);
    expect(r.warnings.join(' ')).toMatch(/Fewer than two/);
    expect(r.parseConfidence).toBeLessThan(1);
  });
});
