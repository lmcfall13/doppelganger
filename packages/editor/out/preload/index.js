let electron = require("electron");
// src/preload/index.ts
electron.contextBridge.exposeInMainWorld("api", {
	saveGraph: (json, currentPath) => electron.ipcRenderer.invoke("graph:save", json, currentPath),
	openGraph: () => electron.ipcRenderer.invoke("graph:open")
});
