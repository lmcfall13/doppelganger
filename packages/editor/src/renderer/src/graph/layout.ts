import type { XYPosition } from '@xyflow/react'

import type { GraphNode, Section } from './schema'

/*
 * The sections are stacked swimlanes: App, then Server, then Database (decision 0009). Flow
 * runs left to right, so a call dips down a lane per hop and comes back up.
 *
 * A lane is not a fixed box. It is a stepped shape, all 90° corners, that wraps every node in
 * its section: where a node sticks out of its lane, the lane bulges around it and the lane next
 * to it steps out of the way. The canvas is cut into vertical slices at every node's edges,
 * and each slice gives each lane a top and a bottom.
 */

const ORDER: Section[] = ['app', 'server', 'database']

/** Where each lane sits when nothing pushes it. Every lane is at least this big. */
export const homeBands: Record<Section, { top: number; bottom: number }> = {
  app: { top: 0, bottom: 640 },
  server: { top: 680, bottom: 1020 },
  database: { top: 1060, bottom: 1400 },
}

const PAD = 40 // room around each node inside its lane
const GAP = 40 // space between two lanes
const MIN_HEIGHT = 200 // a lane never gets thinner than this
const MIN_WIDTH = 1600
const FALLBACK = { width: 270, height: 160 } // size of a node not yet measured

export type Box = { section: Section; x: number; y: number; width: number; height: number }
export type Slice = { x0: number; x1: number; top: number; bottom: number }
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
    const inSlice = padded.filter((b) => b.x0 < x1 && b.x1 > x0)
    const own = (s: Section) => {
      const mine = inSlice.filter((b) => b.section === s)
      return mine.length ? { top: Math.min(...mine.map((b) => b.top)), bottom: Math.max(...mine.map((b) => b.bottom)) } : null
    }

    // Top down: each lane wraps its own nodes, and starts below the lane above it.
    const band: Record<Section, { top: number; bottom: number }> = { app: { top: 0, bottom: 0 }, server: { top: 0, bottom: 0 }, database: { top: 0, bottom: 0 } }
    let above: number | null = null
    for (const s of ORDER) {
      const mine = own(s)
      let top = Math.max(homeBands[s].top, above === null ? -Infinity : above + GAP)
      if (mine) top = Math.min(top, mine.top)
      const bottom = Math.max(homeBands[s].bottom, mine?.bottom ?? -Infinity, top + MIN_HEIGHT)
      band[s] = { top, bottom }
      above = bottom
    }
    // Bottom up: a lane whose nodes reach up into the one above makes that one step back.
    for (let j = ORDER.length - 2; j >= 0; j--) {
      const [upper, lower] = [band[ORDER[j]], band[ORDER[j + 1]]]
      if (upper.bottom > lower.top - GAP) {
        upper.bottom = Math.max(own(ORDER[j])?.bottom ?? -Infinity, upper.top + MIN_HEIGHT, lower.top - GAP)
      }
    }
    for (const s of ORDER) slices[s].push({ x0, x1, ...band[s] })
  }

  return ORDER.map((section) => {
    const merged = mergeSlices(slices[section])
    return { section, slices: merged, path: outline(merged), label: { x: merged[0].x0 + 18, y: merged[0].top + 14 } }
  })
}

/** Joins neighboring slices with the same top and bottom, so the outline has no extra corners. */
function mergeSlices(slices: Slice[]): Slice[] {
  const out: Slice[] = []
  for (const s of slices) {
    const last = out[out.length - 1]
    if (last && last.top === s.top && last.bottom === s.bottom) last.x1 = s.x1
    else out.push({ ...s })
  }
  return out
}

/** The lane's outline: along the tops left to right, then back along the bottoms. */
function outline(slices: Slice[]): string {
  const top = slices.flatMap((s) => [`${s.x0},${s.top}`, `${s.x1},${s.top}`])
  const bottom = [...slices].reverse().flatMap((s) => [`${s.x1},${s.bottom}`, `${s.x0},${s.bottom}`])
  return `M${[...top, ...bottom].join('L')}Z`
}

const sliceAt = (shape: LaneShape, x: number) =>
  shape.slices.find((s) => x >= s.x0 && x < s.x1) ??
  (x < shape.slices[0].x0 ? shape.slices[0] : shape.slices[shape.slices.length - 1])

/** The section a point falls in. Outside every lane, the nearest lane wins. */
export function sectionAt(shapes: LaneShape[], p: XYPosition): Section {
  const distance = (shape: LaneShape) => {
    const s = sliceAt(shape, p.x)
    return Math.max(s.top - p.y, 0, p.y - s.bottom)
  }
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
