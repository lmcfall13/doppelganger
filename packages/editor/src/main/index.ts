import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const graphFilter = { name: 'Doppelgänger graph', extensions: ['json'] }

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    title: 'Doppelgänger',
    backgroundColor: '#1d1e21',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
    },
  })

  // electron-vite sets this in dev so the renderer hot-reloads.
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

// Graphs are plain JSON files so they diff and merge cleanly in git.
ipcMain.handle('graph:save', async (_event, json: string, currentPath?: string) => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    defaultPath: currentPath ?? 'graph.json',
    filters: [graphFilter],
  })
  if (canceled || !filePath) return null
  await writeFile(filePath, json, 'utf8')
  return filePath
})

ipcMain.handle('graph:open', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    filters: [graphFilter],
    properties: ['openFile'],
  })
  if (canceled || filePaths.length === 0) return null
  return { path: filePaths[0], json: await readFile(filePaths[0], 'utf8') }
})

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
