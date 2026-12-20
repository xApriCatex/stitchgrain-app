// The chart symbols, drawn by us on a 10 by 10 square: 25 shapes told apart at a glance, then the same 25 in white on
// black. One list serves the screen and the printed chart, so a thread looks the same on both.
export type Shape = { d: string; /** Drawn as an outline of this width; filled when absent. */ line?: number };

const HEART = 'M5 8.6L1.6 5A2 2 0 0 1 5 2.8A2 2 0 0 1 8.4 5Z';
const STAR = 'M5 1.2L6.1 3.9L9 4.1L6.8 6L7.5 8.8L5 7.3L2.5 8.8L3.2 6L1 4.1L3.9 3.9Z';

export const SHAPES: Shape[] = [
  { d: 'M2.6 5A2.4 2.4 0 1 0 7.4 5A2.4 2.4 0 1 0 2.6 5Z' },
  { d: 'M2 2L8 8M8 2L2 8', line: 1.5 },
  { d: 'M5 1.6L8.6 8.2H1.4Z' },
  { d: 'M5 1.5V8.5M1.5 5H8.5', line: 1.5 },
  { d: 'M2.3 2.3H7.7V7.7H2.3Z', line: 1.2 },
  { d: HEART },
  { d: 'M8 1.8L2 8.2', line: 1.5 },
  { d: 'M2 5A3 3 0 1 0 8 5A3 3 0 1 0 2 5Z', line: 1.2 },
  { d: 'M5 1.2L8.8 5L5 8.8L1.2 5Z' },
  { d: 'M1.6 5H8.4', line: 1.8 },
  { d: 'M5 8.4L8.6 1.8H1.4Z', line: 1.2 },
  { d: STAR },
  { d: 'M2.4 2.4H7.6V7.6H2.4Z' },
  { d: 'M2 1.8L8 8.2', line: 1.5 },
  { d: 'M5 8.6V1.8M2.2 4.6L5 1.8L7.8 4.6', line: 1.3 },
  { d: 'M2 1.8H8L2 8.2H8Z' },
  { d: 'M5 1.5L8.5 5L5 8.5L1.5 5Z', line: 1.2 },
  { d: 'M2 3.4H8M2 6.6H8', line: 1.4 },
  { d: 'M5 1.5V8.5M2 3.2L8 6.8M8 3.2L2 6.8', line: 1.1 },
  { d: 'M1.8 2H8.2M5 2V8.4', line: 1.5 },
  { d: 'M1.8 8.2V1.8L8.2 8.2V1.8Z' },
  { d: 'M3 1.8L7 5L3 8.2', line: 1.5 },
  { d: 'M2.4 1.6V8.2H8', line: 1.5 },
  { d: 'M1.6 5A3.4 3.4 0 0 1 8.4 5Z' },
  { d: 'M2.6 1.8V8.2M7.4 1.8V8.2M2.6 5H7.4', line: 1.4 },
];

/** A thread's symbol by its place in the pattern. */
export const symbolOf = (place: number): Shape & { white: boolean } => ({ ...SHAPES[place % SHAPES.length], white: place >= SHAPES.length });
