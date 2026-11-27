import type { TextStyle } from 'react-native';

// The app's design tokens. Screens take every colour, size and space from here.

export const colors = {
  /** Screen background, a cool off-white. */
  chalk: '#F5F6FA',
  /** Names and body text. */
  ink: '#1E2230',
  /** Dates and secondary text: 5.6:1 on chalk. */
  slate: '#5B6274',
  /** Lines between groups. */
  rule: '#DDE1EA',
  /** The streak. */
  ember: '#B8430F',
  /** Text on a person colour. */
  onPerson: '#FFFFFF',
} as const;

/**
 * Each person's own colour: the circle behind their initial, and the band on their profile.
 * All read white text at 4.5:1 or better.
 */
const PERSON_COLORS = ['#B3261E', '#1F5FA8', '#2E7D32', '#9A5B00', '#7B3FA0', '#00695C'];

/** The same person always gets the same colour, wherever they appear. */
export function personColor(userId: string): string {
  let sum = 0;
  for (let i = 0; i < userId.length; i++) sum += userId.charCodeAt(i);
  return PERSON_COLORS[sum % PERSON_COLORS.length];
}

export const type = {
  name: { fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -0.6 },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' },
  fact: { fontSize: 16, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
  small: { fontSize: 13, lineHeight: 18, fontWeight: '400', fontVariant: ['tabular-nums'] },
  button: { fontSize: 16, lineHeight: 20, fontWeight: '700' },
} satisfies Record<string, TextStyle>;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { chip: 999, button: 12, avatar: 999 } as const;
