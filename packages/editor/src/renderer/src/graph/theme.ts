import type { DataType, NodeKind } from './schema'

// Placeholder palette. The colors are open (Luke, 2026-10-26), so change them here and
// nowhere else.

export const dataTypeColor: Record<DataType, string> = {
  string: '#e45bd7',
  number: '#3fbf7f',
  boolean: '#d9534f',
  json: '#4a90e2',
  list: '#e0a93a',
  any: '#9aa0a6',
}

export const nodeKindColor: Record<NodeKind, string> = {
  event: '#a8352f',
  action: '#2f63a8',
  flow: '#55585e',
  async: '#7348a8',
  element: '#3f6b4c',
}

export const nodeKindLabel: Record<NodeKind, string> = {
  event: 'Event',
  action: 'Action',
  flow: 'Flow',
  async: 'Wait',
  element: 'Screen element',
}

export const execColor = '#f2f2f2'
