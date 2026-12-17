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
export const MULTI_HINTS =
  /(select|choose|mark|pick|tick|identify)\s+(all|any\s+|the\s+)?(two|three|four|2|3|4|more than one|every|all)|all that apply|one or more|more than one (option|answer|is correct)|multiple (correct|answers|options)|(two|three|2|3) (correct|right) (answers|options)|which of the following are (correct|true|incorrect|false)/i;

const COUNT_WORDS: Record<string, number> = { two: 2, three: 3, four: 4, '2': 2, '3': 3, '4': 4 };

/** How many answers the wording asks for ("Select the two best options" -> 2), or null if not stated. */
export function expectedAnswerCount(q: { question: string }): number | null {
  const m = q.question.match(
    /(?:select|choose|mark|pick|tick|identify)\s+(?:any\s+|the\s+)?(two|three|four|2|3|4)\b|\b(two|three|four|2|3|4)\s+(?:correct|right|best)\s+(?:answers|options|choices)/i,
  );
  const word = (m?.[1] ?? m?.[2])?.toLowerCase();
  return word ? (COUNT_WORDS[word] ?? null) : null;
}

/** Decides automatically whether a question allows several answers: the flag, or wording such as "select all that apply". */
export function isMultiAnswer(q: { question: string; multipleAnswer?: boolean }): boolean {
  return !!q.multipleAnswer || MULTI_HINTS.test(q.question);
}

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

/** Line that clearly begins a new question ("Q2.", "Question 3:", "2)" etc.). */
const QUESTION_START = /^\s*(?:(q(?:uestion)?\s*\.?\s*)(\d{1,3})|(\d{1,3}))\s*[.):\]-]?\s+\S/i;
const LETTER_OPTION = /^\s*[([]?\s*[A-Ha-h]\s*[)\].:-]\s*\S/;

/**
 * Splits OCR text that may contain several MCQs into separate questions.
 * A numbered line starts a new question when the current block already has
 * at least two lettered options, or when it is explicitly prefixed with "Q"/"Question".
 */
export function parseMcqDocument(rawText: string): ParsedMcq[] {
  const lines = rawText.replace(/\r\n?/g, '\n').split('\n');
  const blocks: string[][] = [[]];
  let letterOptions = 0;
  for (const line of lines) {
    const m = line.match(QUESTION_START);
    const explicit = !!m?.[1];
    const current = blocks[blocks.length - 1]!;
    if (m && current.some((l) => l.trim()) && (explicit || letterOptions >= 2)) {
      blocks.push([line]);
      letterOptions = 0;
      continue;
    }
    if (LETTER_OPTION.test(line)) letterOptions++;
    current.push(line);
  }
  const parsed = blocks
    .map((b) => b.join('\n').trim())
    .filter(Boolean)
    .map(parseMcqText)
    .filter((p) => p.question.length > 0 || p.options.length > 0);
  return parsed.length > 0 ? parsed : [parseMcqText(rawText)];
}
