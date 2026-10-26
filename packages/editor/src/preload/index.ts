import { contextBridge, ipcRenderer } from 'electron'

// The only bridge between the sandboxed renderer and Node. Anything that touches the disk,
// the agent or child processes gets a method here and a handler in src/main.
const api = {
  saveGraph: (json: string, currentPath?: string): Promise<string | null> =>
    ipcRenderer.invoke('graph:save', json, currentPath),
  openGraph: (): Promise<{ path: string; json: string } | null> => ipcRenderer.invoke('graph:open'),
}

contextBridge.exposeInMainWorld('api', api)

export type EditorApi = typeof api
