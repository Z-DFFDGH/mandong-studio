// 开发用 UI 冒烟测试：无头启动界面，走一遍「新建工程 → 上传素材 → 切页签」并截图
// 用法：env -u ELECTRON_RUN_AS_NODE ./node_modules/electron/dist/electron.exe scripts/ui-shot.cjs
const {app, BrowserWindow, ipcMain} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, '.devdata', 'ui-shots');
const dataDir = path.join(root, '.devdata', 'ui-test-data');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const consoleErrors = [];

app.whenReady().then(async () => {
	try {
		fs.rmSync(outDir, {recursive: true, force: true});
		fs.rmSync(dataDir, {recursive: true, force: true});
		fs.mkdirSync(outDir, {recursive: true});
		process.env.MANDONG_DATA_DIR = dataDir;

		const {startServer} = await import(
			pathToFileURL(path.join(root, 'dist/electron/server/index.mjs')).href
		);
		const s = await startServer({port: 0});
		const base = `http://127.0.0.1:${s.port}`;
		console.log('server', base, 'dataDir', s.dataDir);
		ipcMain.handle('server-info', () => ({port: s.port, dataDir: s.dataDir, appRoot: s.appRoot}));

		const win = new BrowserWindow({
			width: 1440,
			height: 920,
			show: false,
			webPreferences: {
				preload: path.join(root, 'dist/electron/preload.cjs'),
				contextIsolation: true,
				nodeIntegration: false,
			},
		});
		win.webContents.on('console-message', (_e, level, message) => {
			if (level >= 2) consoleErrors.push(message);
		});
		await win.loadFile(path.join(root, 'dist/renderer/index.html'));
		await sleep(1500);

		const shot = async (name) => {
			const img = await win.webContents.capturePage();
			fs.writeFileSync(path.join(outDir, name), img.toPNG());
			console.log('shot', name);
		};

		await shot('1-empty.png');

		// 点击空状态主按钮 → 打开新建弹窗
		const opened = await win.webContents.executeJavaScript(
			`(() => { const b = document.querySelector('.hero-cta'); if (!b) return false; b.click(); return true; })()`,
		);
		console.log('clicked hero cta:', opened);
		await sleep(500);
		await shot('2-modal.png');

		// 输入工程名并提交
		await win.webContents.executeJavaScript(`(() => {
			const el = document.querySelector('.modal .input');
			if (!el) return false;
			const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
			setter.call(el, '雨夜重逢');
			el.dispatchEvent(new Event('input', {bubbles: true}));
			return true;
		})()`);
		await sleep(200);
		const submitted = await win.webContents.executeJavaScript(
			`(() => { const b = document.querySelector('.modal .btn.primary'); if (!b) return false; b.click(); return true; })()`,
		);
		console.log('submitted create:', submitted);
		await sleep(1600);
		await shot('3-project-assets.png');

		// 通过接口上传素材（模拟真实上传接口）
		const projects = await (await fetch(`${base}/api/projects`)).json();
		const pid = projects.projects[0]?.id;
		console.log('projects:', projects.projects.map((p) => `${p.id}:${p.name}`).join(', '));
		if (pid) {
			const demo = path.join(root, '.devdata', 'projects', 'demo', 'public');
			const fd = new FormData();
			fd.append('category', 'bg');
			fd.append('files', new Blob([fs.readFileSync(path.join(demo, 'bg', 'street.png'))]), 'street.png');
			await fetch(`${base}/api/projects/${pid}/assets`, {method: 'POST', body: fd});
			const fd2 = new FormData();
			fd2.append('category', 'char');
			fd2.append('files', new Blob([fs.readFileSync(path.join(demo, 'char', 'a.png'))]), 'a.png');
			fd2.append('files', new Blob([fs.readFileSync(path.join(demo, 'char', 'b.png'))]), 'b.png');
			const up = await (await fetch(`${base}/api/projects/${pid}/assets`, {method: 'POST', body: fd2})).json();
			console.log('uploaded:', (up.uploaded ?? []).map((u) => u.rel).join(', '));

			// 刷新页面让素材列表重新加载
			await win.webContents.reload();
			await sleep(1800);
			await win.webContents.executeJavaScript(
				`(() => { const t = [...document.querySelectorAll('.tab')].find(x => x.textContent.includes('素材')); if (t) t.click(); return !!t; })()`,
			);
			await sleep(1200);
			await shot('4-assets-loaded.png');
			await sleep(3000);
			await shot('4b-assets-loaded.png');

			// 切到配音页
			await win.webContents.executeJavaScript(
				`(() => { const t = [...document.querySelectorAll('.tab')].find(x => x.textContent.includes('配音')); if (t) t.click(); return !!t; })()`,
			);
			await sleep(1200);
			await shot('5-voice.png');

			// 切到对话页
			await win.webContents.executeJavaScript(
				`(() => { const t = [...document.querySelectorAll('.tab')].find(x => x.textContent.includes('对话')); if (t) t.click(); return !!t; })()`,
			);
			await sleep(600);
			await shot('6-chat.png');
		}

		console.log('console errors:', JSON.stringify(consoleErrors.slice(0, 10)));
		s.server.close();
	} catch (e) {
		console.error('ui-shot failed:', e);
	}
	app.quit();
});
