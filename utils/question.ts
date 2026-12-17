import type { McqOption, McqQuestion } from '@/types';

export const optionLetter = (index: number) => String.fromCharCode(65 + index);
export const MAX_OPTIONS = 10;

export function emptyQuestion(): McqQuestion {
  return {
    question: '',
    options: ['A', 'B', 'C', 'D'].map((label) => ({ label, text: '' })),
    multipleAnswer: false,
  };
}

/** Re-labels options sequentially (A, B, C...) after edits. */
export function relabel(options: McqOption[]): McqOption[] {
  return options.map((o, i) => ({ ...o, label: optionLetter(i) }));
}

/** Trims text and removes blank options before sending to the backend. */
export function normalizeQuestion(q: McqQuestion): McqQuestion {
  const options = relabel(
    q.options.map((o) => ({ ...o, text: o.text.replace(/\s+/g, ' ').trim() })).filter((o) => o.text.length > 0),
  );
  return { question: q.question.replace(/\s+/g, ' ').trim(), options, multipleAnswer: q.multipleAnswer };
}

export function validateQuestion(q: McqQuestion): string | null {
  const n = normalizeQuestion(q);
  if (n.question.length < 3) return 'Enter the question text.';
  if (n.options.length < 2) return 'Add at least two answer options.';
  if (new Set(n.options.map((o) => o.text.toLowerCase())).size !== n.options.length)
    return 'Two options have the same text. Please check them.';
  return null;
}

const MULTI_HINTS =
  /(select|choose|mark|pick|tick|identify)\s+(all|any\s+|the\s+)?(two|three|four|2|3|4|more than one|every|all)|all that apply|one or more|more than one (option|answer|is correct)|multiple (correct|answers|options)|(two|three|2|3) (correct|right) (answers|options)|which of the following are (correct|true|incorrect|false)/i;

/** Same rule as the backend: multi-answer if flagged or the wording says so. */
export function isMultiAnswer(q: { question: string; multipleAnswer?: boolean }): boolean {
  return !!q.multipleAnswer || MULTI_HINTS.test(q.question);
}
