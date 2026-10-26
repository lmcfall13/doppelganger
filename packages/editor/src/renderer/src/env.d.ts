import type { EditorApi } from '../../preload'

declare global {
  interface Window {
    /** Present in Electron, absent when the renderer runs in a plain browser. */
    api?: EditorApi
  }
}
