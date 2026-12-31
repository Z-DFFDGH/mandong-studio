// Electron 主进程（CJS 入口：Electron 33 对 ESM main 有加载缺陷，用 CJS 最稳）
const {app, BrowserWindow, ipcMain, shell, dialog} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');

// 把主进程日志同时写入 userData/logs/main.log，方便排查安装版的问题
const writeLog = (level, args) => {
	try {
		const dir = path.join(app.getPath('userData'), 'logs');
		fs.mkdirSync(dir, {recursive: true});
		const line = `[${new Date().toISOString()}] [${level}] ${args.map((a) => (a && a.stack ? a.stack : typeof a === 'string' ? a : JSON.stringify(a))).join(' ')}\n`;
		fs.appendFileSync(path.join(dir, 'main.log'), line, 'utf8');
	} catch {
		/* ignore */
	}
};
for (const level of ['log', 'warn', 'error']) {
	const orig = console[level].bind(console);
	console[level] = (...args) => {
		writeLog(level, args);
		orig(...args);
	};
}
process.on('uncaughtException', (err) => console.error('[uncaught]', err));
process.on('unhandledRejection', (err) => console.error('[unhandled]', err));

let mainWindow = null;
let serverInfo = null;
let serverPort = null;

// 单实例：重复双击桌面图标时，把已有窗口唤到前台，而不是再起一套后端和配音引擎
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
	app.quit();
} else {
	app.on('second-instance', () => {
		if (mainWindow) {
			if (mainWindow.isMinimized()) mainWindow.restore();
			mainWindow.show();
			mainWindow.focus();
		}
	});
}

const createWindow = async () => {
	// 应用图标（开发与安装版都在 app/build/icon.png）
	const iconPath = path.join(__dirname, '..', '..', 'build', 'icon.png');
	mainWindow = new BrowserWindow({
		width: 1440,
		height: 920,
		minWidth: 1100,
		minHeight: 700,
		title: '漫动 Studio',
		backgroundColor: '#0b0714',
		icon: fs.existsSync(iconPath) ? iconPath : undefined,
		autoHideMenuBar: true,
		webPreferences: {
			preload: path.join(__dirname, 'preload.cjs'),
			contextIsolation: true,
			nodeIntegration: false,
		},
	});

	mainWindow.webContents.setWindowOpenHandler(({url}) => {
		shell.openExternal(url);
		return {action: 'deny'};
	});

	const devUrl = process.env.VITE_DEV_SERVER_URL;
	mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => console.error('[renderer] did-fail-load', code, desc, url));
	mainWindow.webContents.on('render-process-gone', (_e, details) => console.error('[renderer] gone', details));
	if (devUrl) {
		await mainWindow.loadURL(devUrl);
		mainWindow.webContents.openDevTools({mode: 'detach'});
	} else {
		await mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
	}

	mainWindow.on('closed', () => {
		mainWindow = null;
	});
};

app.whenReady().then(async () => {
	if (!gotLock) return;
	try {
		const serverUrl = pathToFileURL(path.join(__dirname, 'server', 'index.mjs')).href;
		const {startServer} = await import(serverUrl);
		serverInfo = await startServer({userDataDir: app.getPath('userData')});
		serverPort = serverInfo.port;
		console.log(`[mandong] 后端已启动 http://127.0.0.1:${serverPort}`);
		console.log(`[mandong] 数据目录 ${serverInfo.dataDir}`);
	} catch (err) {
		console.error('[mandong] 后端启动失败:', err);
		dialog.showErrorBox('漫动 Studio 启动失败', String(err && err.stack ? err.stack : err));
		app.quit();
		return;
	}

	await createWindow();

	app.on('activate', () => {
		if (BrowserWindow.getAllWindows().length === 0) createWindow();
	});
});

app.on('window-all-closed', () => {
	if (process.platform !== 'darwin') {
		app.quit();
	}
});

app.on('will-quit', () => {
	// 关闭软件时一并结束由本软件托管启动的配音引擎进程
	try {
		serverInfo?.stopVoice?.();
	} catch {
		/* ignore */
	}
});

ipcMain.handle('server-info', () => ({
	port: serverPort,
	dataDir: serverInfo && serverInfo.dataDir,
	appRoot: serverInfo && serverInfo.appRoot,
}));

ipcMain.handle('pick-files', async (_e, {category} = {}) => {
	const win = BrowserWindow.getFocusedWindow();
	const filters = {
		bg: [{name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif']}],
		char: [{name: '立绘(透明PNG)', extensions: ['png', 'webp']}],
		sfx: [{name: '音效', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'aac']}],
		audio: [{name: '音频', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac']}],
	};
	const result = await dialog.showOpenDialog(win, {
		properties: ['openFile', 'multiSelections'],
		filters: filters[category] || [{name: '所有文件', extensions: ['*']}],
	});
	return result.canceled ? [] : result.filePaths;
});

ipcMain.handle('save-video-as', async (_e, {srcPath} = {}) => {
	const win = BrowserWindow.getFocusedWindow();
	const result = await dialog.showSaveDialog(win, {
		title: '导出成片',
		defaultPath: 'video.mp4',
		filters: [{name: 'MP4 视频', extensions: ['mp4']}],
	});
	if (result.canceled || !result.filePath) return null;
	try {
		const fs = require('node:fs');
		fs.copyFileSync(srcPath, result.filePath);
		return result.filePath;
	} catch (err) {
		return null;
	}
});

ipcMain.handle('open-path', (_e, p) => {
	shell.openPath(p);
});
