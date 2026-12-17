/** Demo questions used by mock OCR. `answer` drives the simulated "correct" answer in mock AI mode. */
export interface MockSample {
  rawText: string;
  answer: string[];
}

export const MOCK_SAMPLES: MockSample[] = [
  {
    rawText: [
      'Q1. Which planet in our solar system is known as the Red Planet?',
      'A) Venus',
      'B) Mars',
      'C) Jupiter',
      'D) Mercury',
    ].join('\n'),
    answer: ['B'],
  },
  {
    rawText: [
      'Which data structure follows the First-In, First-Out (FIFO)',
      'principle?',
      '(a) Stack',
      '(b) Queue',
      '(c) Binary tree',
      '(d) Hash map',
    ].join('\n'),
    answer: ['B'],
  },
  {
    rawText: [
      'Select all that apply: Which of the following are prime numbers?',
      'A. 2',
      'B. 9',
      'C. 13',
      'D. 21',
      'E. 15',
    ].join('\n'),
    answer: ['A', 'C'],
  },
  {
    rawText: 'What is the chemical symbol for gold? A) Ag B) Au C) Gd D) Go',
    answer: ['B'],
  },
  {
    rawText: [
      '1. What is the boiling point of water at sea level?',
      'A) 90 °C',
      'B) 100 °C',
      'C) 110 °C',
      'D) 120 °C',
      '2. Which gas do plants absorb from the atmosphere?',
      'A) Oxygen',
      'B) Nitrogen',
      'C) Carbon dioxide',
      'D) Helium',
    ].join('\n'),
    answer: ['B'],
  },
];
