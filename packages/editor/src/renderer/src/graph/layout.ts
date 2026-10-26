import type { XYPosition } from '@xyflow/react'

import type { Section } from './schema'

/*
 * Two ways to lay the sections out, built side by side so they can be compared (Luke,
 * 2026-10-26). Flow runs left to right in both.
 * - rows: App, Server and Database are stacked swimlanes. A call dips down into the server
 *   and the database and comes back up, and time keeps running to the right.
 * - columns: the sections sit side by side, so a reply has to run back left into the App.
 */
export type Layout = 'rows' | 'columns'

export type Lane = { section: Section; x: number; y: number; width: number; height: number }

export const lanes: Record<Layout, Lane[]> = {
  rows: [
    { section: 'app', x: -60, y: 0, width: 3060, height: 640 },
    { section: 'server', x: -60, y: 680, width: 3060, height: 330 },
    { section: 'database', x: -60, y: 1050, width: 3060, height: 330 },
  ],
  columns: [
    { section: 'app', x: -60, y: 0, width: 1540, height: 1500 },
    { section: 'server', x: 1520, y: 0, width: 440, height: 1500 },
    { section: 'database', x: 2000, y: 0, width: 440, height: 1500 },
  ],
}

/** The section a point falls in. Outside every lane, the nearest lane wins. */
export function sectionAt(layout: Layout, p: XYPosition): Section {
  const distance = (l: Lane) =>
    Math.hypot(Math.max(l.x - p.x, 0, p.x - (l.x + l.width)), Math.max(l.y - p.y, 0, p.y - (l.y + l.height)))
  return lanes[layout].reduce((best, l) => (distance(l) < distance(best) ? l : best)).section
}

/** The box around every lane, for framing the whole canvas. */
export function laneBounds(layout: Layout) {
  const ls = lanes[layout]
  const x = Math.min(...ls.map((l) => l.x))
  const y = Math.min(...ls.map((l) => l.y))
  const width = Math.max(...ls.map((l) => l.x + l.width)) - x
  const height = Math.max(...ls.map((l) => l.y + l.height)) - y
  return { x, y, width, height }
}
