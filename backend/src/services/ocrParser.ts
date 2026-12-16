import type { McqOption } from '../types/index.js';

export interface ParsedMcq {
  question: string;
  options: McqOption[];
  multipleAnswer: boolean;
  /** 0-1 heuristic score of how cleanly the text was parsed. */
  parseConfidence: number;
  warnings: string[];
}

const OPTION_LINE = /^\s*[([]?\s*([A-Ha-h]|[1-8])\s*[)\].:-]\s*(.+)$/;
const INLINE_OPTION = /(?:^|\s)[([]?([A-Ha-h])[)\].]\s+/g;
const MULTI_HINTS =
  /(select|choose|mark|pick)\s+(all|two|three|more than one|every)|all that apply|one or more|multiple (correct|answers)/i;

const ROMAN_OR_DIGIT_TO_LETTER: Record<string, string> = {
  '1': 'A', '2': 'B', '3': 'C', '4': 'D', '5': 'E', '6': 'F', '7': 'G', '8': 'H',
};

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Splits a single line like "A) Paris B) London C) Rome" into options. */
function splitInlineOptions(line: string): McqOption[] | null {
  const matches = [...line.matchAll(INLINE_OPTION)];
  if (matches.length < 2) return null;
  const letters = matches.map((m) => m[1]!.toUpperCase());
  // Require sequential letters starting at A to avoid false positives in prose.
  if (letters.some((l, i) => l !== String.fromCharCode(65 + i))) return null;
  const options: McqOption[] = [];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i]!;
    const start = m.index! + m[0].length;
    const end = i + 1 < matches.length ? matches[i + 1]!.index! : line.length;
    options.push({ label: letters[i]!, text: clean(line.slice(start, end)) });
  }
  return options.every((o) => o.text.length > 0) ? options : null;
}

/**
 * Converts raw OCR text into a question and labelled options.
 * Handles "A)", "(a)", "A.", "1)" styles, inline option rows and wrapped lines.
 */
export function parseMcqText(rawText: string): ParsedMcq {
  const warnings: string[] = [];
  const lines = rawText
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const questionLines: string[] = [];
  const options: McqOption[] = [];
  let usedDigits = false;

  for (const line of lines) {
    if (options.length === 0) {
      const inline = splitInlineOptions(line);
      if (inline) {
        // Text before the first inline option belongs to the question.
        const firstIdx = line.search(/[([]?[Aa][)\].]\s+/);
        if (firstIdx > 0) questionLines.push(line.slice(0, firstIdx));
        options.push(...inline);
        continue;
      }
    }
    const m = line.match(OPTION_LINE);
    const nextExpected = String.fromCharCode(65 + options.length);
    if (m) {
      let label = m[1]!.toUpperCase();
      if (/[1-8]/.test(label)) {
        // Digit labels only count as options once the question has started.
        if (questionLines.length === 0 && options.length === 0) {
          questionLines.push(line.replace(/^\s*\d+\s*[).:-]\s*/, ''));
          continue;
        }
        label = ROMAN_OR_DIGIT_TO_LETTER[label] ?? label;
        usedDigits = true;
      }
      if (label === nextExpected || (options.length === 0 && label === 'A')) {
        options.push({ label, text: clean(m[2]!) });
        continue;
      }
    }
    if (options.length === 0) questionLines.push(line);
    else {
      // Wrapped continuation of the previous option.
      const last = options[options.length - 1]!;
      last.text = clean(`${last.text} ${line}`);
    }
  }

  let question = clean(questionLines.join(' ')).replace(/^(q(uestion)?\s*\d*\s*[).:-]\s*)/i, '');
  if (!question) warnings.push('No question text detected.');
  if (options.length < 2) warnings.push('Fewer than two answer options detected. Please add them manually.');
  if (usedDigits) warnings.push('Numeric option labels were converted to letters.');
  if (question.length > 4000) {
    question = question.slice(0, 4000);
    warnings.push('Question text was truncated.');
  }

  const multipleAnswer = MULTI_HINTS.test(question);
  let parseConfidence = 1;
  if (!question) parseConfidence -= 0.5;
  if (options.length < 2) parseConfidence -= 0.4;
  if (usedDigits) parseConfidence -= 0.1;

  return { question, options, multipleAnswer, parseConfidence: Math.max(0, Math.round(parseConfidence * 100) / 100), warnings };
}
