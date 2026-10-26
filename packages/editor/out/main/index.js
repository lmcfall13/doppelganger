let electron = require("electron");
let node_fs_promises = require("node:fs/promises");
let node_path = require("node:path");
// src/main/index.ts
var graphFilter = {
	name: "Doppelgänger graph",
	extensions: ["json"]
};
function createWindow() {
	const win = new electron.BrowserWindow({
		width: 1440,
		height: 900,
		title: "Doppelgänger",
		backgroundColor: "#1d1e21",
		webPreferences: {
			preload: (0, node_path.join)(__dirname, "../preload/index.js"),
			contextIsolation: true,
			sandbox: true
		}
	});
	if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL);
	else win.loadFile((0, node_path.join)(__dirname, "../renderer/index.html"));
}
electron.ipcMain.handle("graph:save", async (_event, json, currentPath) => {
	const { canceled, filePath } = await electron.dialog.showSaveDialog({
		defaultPath: currentPath ?? "graph.json",
		filters: [graphFilter]
	});
	if (canceled || !filePath) return null;
	await (0, node_fs_promises.writeFile)(filePath, json, "utf8");
	return filePath;
});
electron.ipcMain.handle("graph:open", async () => {
	const { canceled, filePaths } = await electron.dialog.showOpenDialog({
		filters: [graphFilter],
		properties: ["openFile"]
	});
	if (canceled || filePaths.length === 0) return null;
	return {
		path: filePaths[0],
		json: await (0, node_fs_promises.readFile)(filePaths[0], "utf8")
	};
});
electron.app.whenReady().then(() => {
	createWindow();
	electron.app.on("activate", () => {
		if (electron.BrowserWindow.getAllWindows().length === 0) createWindow();
	});
});
electron.app.on("window-all-closed", () => {
	if (process.platform !== "darwin") electron.app.quit();
});
