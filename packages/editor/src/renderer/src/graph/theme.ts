import type { DataType, NodeKind, Section } from './schema'

// Placeholder palette. The colors are open (Luke, 2026-10-26), so change them here and
// nowhere else.

export const dataTypeColor: Record<DataType, string> = {
  string: '#db2777',
  number: '#16a34a',
  boolean: '#dc2626',
  json: '#2563eb',
  list: '#d97706',
  any: '#9ca3af',
}

export const nodeKindColor: Record<NodeKind, string> = {
  logic: '#475569',
  request: '#2563eb',
  route: '#7c3aed',
  reply: '#7c3aed',
  branch: '#64748b',
  wait: '#d97706',
  ui: '#db2777',
  query: '#059669',
  table: '#059669',
}

export const nodeKindLabel: Record<NodeKind, string> = {
  logic: 'Logic',
  request: 'Call server',
  route: 'Server route',
  reply: 'Reply',
  branch: 'Branch',
  wait: 'Wait',
  ui: 'Update screen',
  query: 'Query',
  table: 'Table',
}

export const sectionColor: Record<Section, string> = {
  app: '#2563eb',
  server: '#7c3aed',
  database: '#059669',
}

export const sectionLabel: Record<Section, string> = {
  app: 'App',
  server: 'Server',
  database: 'Database',
}

export const sectionHint: Record<Section, string> = {
  app: 'Screens and what runs on the phone',
  server: 'Routes and server logic',
  database: 'Tables and queries',
}

export const flowColor = '#334155'
