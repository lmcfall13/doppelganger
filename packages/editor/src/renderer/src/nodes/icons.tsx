import type { IconName } from '../graph/catalog'

// Line icons on a 16px grid. Paths are hand-drawn and deliberately plain.
const paths: Record<IconName, string> = {
  request: 'M4 12 12 4M6.5 4H12v5.5',
  await: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM8 5v3l2 1.5',
  branch: 'M2.5 8h4M6.5 8 12.5 4M6.5 8l6 4M10.5 3h2v2M10.5 13h2v-2',
  if: 'M8 2 14 8 8 14 2 8zM8 6v2.5M8 10.5h.01',
  'list-add': 'M2.5 4h7M2.5 8h7M2.5 12h4M12 9.5v4M10 11.5h4',
  message: 'M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z',
  route: 'M3 3.5h10v3.5H3zM3 9h10v3.5H3zM5.5 5.25h.01M5.5 10.75h.01',
  validate: 'M8 1.8 13 3.8v4c0 3-2.2 5.2-5 6.4C5.2 13 3 10.8 3 7.8v-4zM5.8 8l1.6 1.6L10.4 6.4',
  reply: 'M12 4 4 12M4 6.5V12h5.5',
  query: 'M7 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM10 10l3.5 3.5',
  table: 'M3 4c0-1.1 2.2-2 5-2s5 .9 5 2v8c0 1.1-2.2 2-5 2s-5-.9-5-2zM3 4c0 1.1 2.2 2 5 2s5-.9 5-2M3 8c0 1.1 2.2 2 5 2s5-.9 5-2',
  custom: 'M6 3.5 2.5 8 6 12.5M10 3.5 13.5 8 10 12.5',
  screen: 'M5 1.5h6a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1zM7 12.5h2',
}

export function Icon({ name, size = 14 }: { name: IconName; size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden>
      <path d={paths[name]} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
