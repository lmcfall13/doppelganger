import type { Family } from './catalog'
import type { DataType, Section } from './schema'

// Placeholder palette. The colors are open (Luke, 2026-10-26), so change them here and
// nowhere else.

export const dataTypeColor: Record<DataType, string> = {
  string: '#db2777',
  number: '#16a34a',
  boolean: '#dc2626',
  json: '#2563eb',
  list: '#d97706',
  table: '#0d9488',
  any: '#9ca3af',
}

/** One color per family of functionality, so a node's job reads before its title. */
export const familyColor: Record<Family, string> = {
  network: '#2563eb',
  wait: '#d97706',
  control: '#7c3aed',
  screen: '#db2777',
  data: '#059669',
  custom: '#475569',
}

/**
 * Badge colors for settings with options. Methods follow the colors API tools such as
 * Postman use, so they read at a glance to anyone who has used one.
 */
export const optionColor: Record<string, string> = {
  GET: '#16a34a',
  POST: '#d97706',
  PUT: '#2563eb',
  PATCH: '#7c3aed',
  DELETE: '#dc2626',
  find: '#2563eb',
  insert: '#16a34a',
  update: '#d97706',
  delete: '#dc2626',
  '200': '#16a34a',
  '201': '#16a34a',
  '400': '#dc2626',
  '404': '#dc2626',
  '500': '#dc2626',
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
