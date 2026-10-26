import type { XYPosition } from '@xyflow/react'

import type { GraphNode, Section } from './schema'

/*
 * The sections are stacked swimlanes: App, then Server, then Database (decision 0009). Flow
 * runs left to right, so a call dips down a lane per hop and comes back up.
 *
 * Each lane has a home band that never moves. Where one of its nodes sticks out of that band,
 * the lane grows a bulge around it, with only 90° corners, and the bulge is cut out of the lane
 * it reaches into. Nothing else moves: the lane underneath loses that area and keeps the rest
 * (Luke, 2026-10-26). The canvas is cut into vertical slices at every node's edges, and each
 * slice gives each lane a top and a bottom, or nothing where a bulge took all of it.
 */

const ORDER: Section[] = ['app', 'server', 'database']

/** Where each lane sits. A lane covers this band, except where a neighbor's bulge cuts into it. */
export const homeBands: Record<Section, { top: number; bottom: number }> = {
  app: { top: 0, bottom: 640 },
  server: { top: 680, bottom: 1020 },
  database: { top: 1060, bottom: 1400 },
}

const PAD = 40 // room around each node inside its lane
const GAP = 40 // space between a bulge and the lane it cuts into
const MIN_WIDTH = 1600
const FALLBACK = { width: 270, height: 160 } // size of a node not yet measured

export type Box = { section: Section; x: number; y: number; width: number; height: number }
export type Slice = { x0: number; x1: number; top: number; bottom: number }
/** A lane as drawn. A bulge that cuts all the way through it leaves a gap in its slices. */
export type LaneShape = { section: Section; slices: Slice[]; path: string; label: XYPosition }

/** Each node's box and section, using its measured size once React Flow has one. */
export function boxesOf(nodes: GraphNode[]): Box[] {
  return nodes.map((n) => ({
    section: n.data.section,
    x: n.position.x,
    y: n.position.y,
    width: n.measured?.width ?? FALLBACK.width,
    height: n.measured?.height ?? FALLBACK.height,
  }))
}

export function laneShapes(boxes: Box[]): LaneShape[] {
  const padded = boxes.map((b) => ({ ...b, x0: b.x - PAD, x1: b.x + b.width + PAD, top: b.y - PAD, bottom: b.y + b.height + PAD }))
  const left = Math.min(-60, ...padded.map((b) => b.x0))
  const right = Math.max(left + MIN_WIDTH, ...padded.map((b) => b.x1))
  const cuts = [...new Set([left, right, ...padded.flatMap((b) => [b.x0, b.x1])])].sort((a, b) => a - b)

  const slices: Record<Section, Slice[]> = { app: [], server: [], database: [] }
  for (let i = 0; i < cuts.length - 1; i++) {
    const [x0, x1] = [cuts[i], cuts[i + 1]]
    const here = padded.filter((b) => b.x0 < x1 && b.x1 > x0)

    // Each lane's home band, grown to wrap its own nodes in this slice.
    const own: Partial<Record<Section, { top: number; bottom: number }>> = {}
    const grown = Object.fromEntries(
      ORDER.map((s) => {
        const mine = here.filter((b) => b.section === s)
        if (mine.length) own[s] = { top: Math.min(...mine.map((b) => b.top)), bottom: Math.max(...mine.map((b) => b.bottom)) }
        return [s, { top: Math.min(homeBands[s].top, own[s]?.top ?? Infinity), bottom: Math.max(homeBands[s].bottom, own[s]?.bottom ?? -Infinity) }]
      }),
    ) as Record<Section, { top: number; bottom: number }>

    // Then cut away whatever the lanes above and below reach into, but never its own nodes.
    ORDER.forEach((s, j) => {
      let { top, bottom } = grown[s]
      for (const upper of ORDER.slice(0, j)) top = Math.max(top, grown[upper].bottom + GAP)
      for (const lower of ORDER.slice(j + 1)) bottom = Math.min(bottom, grown[lower].top - GAP)
      if (own[s]) {
        top = Math.min(top, own[s].top)
        bottom = Math.max(bottom, own[s].bottom)
      }
      if (top < bottom) slices[s].push({ x0, x1, top, bottom })
    })
  }

  return ORDER.map((section) => {
    const merged = mergeSlices(slices[section])
    return { section, slices: merged, path: outline(merged), label: { x: merged[0].x0 + 18, y: merged[0].top + 14 } }
  })
}

/** Joins touching slices with the same top and bottom, so the outline has no extra corners. */
function mergeSlices(slices: Slice[]): Slice[] {
  const out: Slice[] = []
  for (const s of slices) {
    const last = out[out.length - 1]
    if (last && last.x1 === s.x0 && last.top === s.top && last.bottom === s.bottom) last.x1 = s.x1
    else out.push({ ...s })
  }
  return out
}

/**
 * The lane's outline: along the tops left to right, then back along the bottoms. A gap where a
 * bulge cut all the way through splits the lane into separate closed shapes.
 */
function outline(slices: Slice[]): string {
  const runs: Slice[][] = []
  for (const s of slices) {
    const run = runs[runs.length - 1]
    if (run && run[run.length - 1].x1 === s.x0) run.push(s)
    else runs.push([s])
  }
  return runs
    .map((run) => {
      const top = run.flatMap((s) => [`${s.x0},${s.top}`, `${s.x1},${s.top}`])
      const bottom = [...run].reverse().flatMap((s) => [`${s.x1},${s.bottom}`, `${s.x0},${s.bottom}`])
      return `M${[...top, ...bottom].join('L')}Z`
    })
    .join('')
}

const sliceAt = (shape: LaneShape, x: number) =>
  shape.slices.reduce((best, s) => {
    const d = (sl: Slice) => Math.max(sl.x0 - x, 0, x - sl.x1)
    return d(s) < d(best) ? s : best
  })

/** The section a point falls in. Outside every lane, the nearest lane wins. */
export function sectionAt(shapes: LaneShape[], p: XYPosition): Section {
  const distance = (shape: LaneShape) =>
    Math.min(...shape.slices.map((s) => Math.hypot(Math.max(s.x0 - p.x, 0, p.x - s.x1), Math.max(s.top - p.y, 0, p.y - s.bottom))))
  return shapes.reduce((best, shape) => (distance(shape) < distance(best) ? shape : best)).section
}

/** Moves a point into a section's lane if it is outside it, keeping its x. */
export function intoLane(shapes: LaneShape[], section: Section, p: XYPosition): XYPosition {
  const s = sliceAt(shapes.find((shape) => shape.section === section)!, p.x)
  return p.y >= s.top && p.y <= s.bottom - 80 ? p : { x: p.x, y: s.top + 60 }
}

/** The box around every lane, for framing the whole canvas. */
export function shapesBounds(shapes: LaneShape[]) {
  const all = shapes.flatMap((s) => s.slices)
  const x = Math.min(...all.map((s) => s.x0))
  const y = Math.min(...all.map((s) => s.top))
  return { x, y, width: Math.max(...all.map((s) => s.x1)) - x, height: Math.max(...all.map((s) => s.bottom)) - y }
}
