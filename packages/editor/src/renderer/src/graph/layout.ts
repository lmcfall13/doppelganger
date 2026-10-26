import type { XYPosition } from '@xyflow/react'

import type { Section } from './schema'

/*
 * The sections are stacked swimlanes: App, then Server, then Database. Flow runs left to
 * right, so a call dips down a lane per hop and comes back up, and the gap it leaves in the
 * App lane shows the app waiting (Luke, 2026-10-26, decision 0009).
 */
export type Lane = { section: Section; x: number; y: number; width: number; height: number }

export const lanes: Lane[] = [
  { section: 'app', x: -60, y: 0, width: 3260, height: 640 },
  { section: 'server', x: -60, y: 680, width: 3260, height: 340 },
  { section: 'database', x: -60, y: 1060, width: 3260, height: 340 },
]

/** The section a point falls in. Outside every lane, the nearest lane wins. */
export function sectionAt(p: XYPosition): Section {
  const distance = (l: Lane) =>
    Math.hypot(Math.max(l.x - p.x, 0, p.x - (l.x + l.width)), Math.max(l.y - p.y, 0, p.y - (l.y + l.height)))
  return lanes.reduce((best, l) => (distance(l) < distance(best) ? l : best)).section
}

/** Moves a point into a section's lane if it is outside it, keeping its x. */
export function intoLane(section: Section, p: XYPosition): XYPosition {
  const lane = lanes.find((l) => l.section === section)!
  const inside = p.y >= lane.y && p.y <= lane.y + lane.height - 80
  return inside ? p : { x: p.x, y: lane.y + 60 }
}

/** The box around every lane, for framing the whole canvas. */
export function laneBounds() {
  const x = Math.min(...lanes.map((l) => l.x))
  const y = Math.min(...lanes.map((l) => l.y))
  const width = Math.max(...lanes.map((l) => l.x + l.width)) - x
  const height = Math.max(...lanes.map((l) => l.y + l.height)) - y
  return { x, y, width, height }
}
