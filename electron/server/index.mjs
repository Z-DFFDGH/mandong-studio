// 本地后端服务：项目 CRUD、素材上传、Agent 流式对话、渲染、配音代理
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const express = require('express');
const cors = require('cors');
const multer = require('multer');

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// —— 工具链（复用 mj 的能力，保证 Agent 和软件行为一致）——
// appRoot 要兼容两种运行位置：源码目录 electron/server 与构建后 dist/electron/server
const findAppRoot = () => {
	let dir = __dirname;
	for (let i = 0; i < 8; i++) {
		if (fs.existsSync(path.join(dir, 'tools', 'mj.mjs'))) return dir;
		const parent = path.dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
	return path.resolve(__dirname, '..', '..');
};
const appRoot = findAppRoot();
const toolsDir = path.join(appRoot, 'tools');
const libDir = path.join(toolsDir, 'lib');
const load = async (name) => await import(pathToFileURL(path.join(libDir, name)).href);

const appNodeModules = path.join(appRoot, 'node_modules');
const templatesDir = path.join(appRoot, 'templates');

const mkdirp = (p) => fs.mkdirSync(p, {recursive: true});

/** 数据目录：优先环境变量；其次 Electron userData；否则用户主目录/漫动Studio */
export const resolveDataDir = (userDataDir) => {
	if (process.env.MANDONG_DATA_DIR) return path.resolve(process.env.MANDONG_DATA_DIR);
	if (userDataDir) return path.resolve(userDataDir);
	return path.join(os.homedir(), '漫动Studio');
};

export const startServer = async ({userDataDir, port = 0} = {}) => {
	const dataDir = resolveDataDir(userDataDir);
	const projectsDir = path.join(dataDir, 'projects');
	mkdirp(projectsDir);

	const [
		{createProject, linkNodeModules},
		{analyzeProject, buildContactSheet},
		{buildManifest, readVoiceConfig},
		{typecheck},
		{compilePreview},
		renderMod,
		voiceMod,
		{findCodex, codexAvailable, runAgent, stopAgent, isAgentRunning},
		voiceStudioMod,
		settingsMod,
		voiceRuntimeMod,
		voiceBundleMod,
	] = await Promise.all([
		load('scaffold.mjs'),
		load('analyze.mjs'),
		load('manifest.mjs'),
		load('typecheck.mjs'),
		load('compile.mjs'),
		load('render.mjs'),
		load('voice.mjs'),
		import('./agent.mjs'),
		import('./voiceStudio.mjs'),
		import('./settings.mjs'),
		import('./voiceRuntime.mjs'),
		import('./voiceBundle.mjs'),
	]);

	const app = express();
	app.use(cors());
	app.use(express.json({limit: '50mb'}));

	const server = http.createServer(app);

	// —— 工具函数 ——
	const readJson = (file, fallback = null) => {
		try {
			return JSON.parse(fs.readFileSync(file, 'utf8'));
		} catch {
			return fallback;
		}
	};
	const writeJson = (file, data) => {
		mkdirp(path.dirname(file));
		fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
	};
	const rel = (base, file) => path.relative(base, file).split(path.sep).join('/');

	// 应用设置：启动时读取并同步到环境变量（配音服务地址等）
	let appSettings = settingsMod.loadSettings(dataDir);
	settingsMod.applyVoiceEnv(appSettings);
	voiceStudioMod.setVoiceDataDir(dataDir);
	// 启动时顺手修复旧副本里仍指向原 VoiceStudio 的 Python 启动器
	try {
		await voiceRuntimeMod.repairOwnRuntime(dataDir);
	} catch {
		/* 忽略：没有自有运行时或修复失败时按原逻辑回退 */
	}
	const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
	const pkgInfo = readJson(path.join(appRoot, 'package.json'), {}) ?? {};
	const appVersion = String(pkgInfo.version ?? '0.0.0');
	const projectPath = (id) => {
		// 安全：id 只能是简单目录名
		if (!/^[\w-]+$/.test(id)) throw new Error('非法工程 id');
		return path.join(projectsDir, id);
	};
	const projectMeta = (dir) => readJson(path.join(dir, 'project.json'), {}) ?? {};
	const listProjects = () => {
		if (!fs.existsSync(projectsDir)) return [];
		return fs
			.readdirSync(projectsDir, {withFileTypes: true})
			.filter((d) => d.isDirectory())
			.map((d) => {
				const dir = path.join(projectsDir, d.name);
				const meta = projectMeta(dir);
				const assets = readJson(path.join(dir, '.mandong', 'assets.json'), {}) ?? {};
				const imgCount = Object.keys(assets).length;
				return {
					id: d.name,
					name: meta.name ?? d.name,
					createdAt: meta.createdAt ?? 0,
					imageCount: imgCount,
					hasVideo: fs.existsSync(path.join(dir, 'out', 'video.mp4')),
				};
			})
			.sort((a, b) => b.createdAt - a.createdAt);
	};

	// ================= 项目 =================
	app.get('/api/projects', (_req, res) => {
		res.json({projects: listProjects()});
	});

	app.post('/api/projects', (req, res) => {
		try {
			const name = (req.body?.name || '未命名工程').slice(0, 60);
			const id = `p${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
			const dir = projectPath(id);
			createProject(dir, {id, name, mjPath: path.join(toolsDir, 'mj.mjs')});
			try {
				linkNodeModules(dataDir);
			} catch (e) {
				console.warn('[mandong] 建立 node_modules 联接失败（不影响使用）:', e?.message ?? e);
			}
			res.json({project: {id, name, ...projectMeta(dir)}});
		} catch (e) {
			res.status(500).json({error: String(e?.message ?? e)});
		}
	});

	app.get('/api/projects/:id', (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const meta = projectMeta(dir);
			const cfg = readVoiceConfig(dir);
			res.json({project: {id: req.params.id, ...meta}, voiceConfig: cfg});
		} catch (e) {
			res.status(404).json({error: String(e.message)});
		}
	});

	app.delete('/api/projects/:id', (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			fs.rmSync(dir, {recursive: true, force: true});
			res.json({ok: true});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	app.put('/api/projects/:id/rename', (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const meta = projectMeta(dir);
			meta.name = (req.body?.name || meta.name).slice(0, 60);
			writeJson(path.join(dir, 'project.json'), meta);
			res.json({ok: true, name: meta.name});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	// ================= 素材 =================
	const upload = multer({storage: multer.memoryStorage(), limits: {fileSize: 200 * 1024 * 1024}});

	app.get('/api/projects/:id/assets', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const assets = await analyzeProject(dir);
			res.json({assets});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	app.post('/api/projects/:id/assets', upload.array('files', 40), async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const category = (req.body?.category || 'auto').slice(0, 20);
			const results = [];
			for (const f of req.files ?? []) {
				// 分类：bg/char/sfx/bgm/voice/prop，auto 按扩展名判断
				const ext = path.extname(f.originalname).toLowerCase();
				const isImage = /\.(png|jpg|jpeg|webp|gif)$/.test(ext);
				const isAudio = /\.(mp3|wav|ogg|m4a|aac|flac)$/.test(ext);
				let cat = category;
				if (cat === 'auto') {
					if (isImage) cat = 'bg';
					else if (isAudio) cat = 'bgm';
					else cat = 'prop';
				} else if ((cat === 'bg' || cat === 'char' || cat === 'prop') && isAudio) {
					// 图片分类里拖进了音频：自动归到音效，避免存错目录
					cat = 'sfx';
				} else if ((cat === 'bgm' || cat === 'sfx' || cat === 'voice') && isImage) {
					cat = 'bg';
				}
				const targetDir = path.join(dir, 'public', cat);
				mkdirp(targetDir);
				const safeName = path.basename(f.originalname).replace(/[^\w.\-\u4e00-\u9fa5]/g, '_');
				const target = path.join(targetDir, safeName);
				fs.writeFileSync(target, f.buffer);
				results.push({name: safeName, category: cat, size: f.size, rel: `public/${cat}/${safeName}`});
			}
			// 重新分析素材
			const assets = await analyzeProject(dir, {force: true});
			res.json({uploaded: results, assets});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	app.delete('/api/projects/:id/assets/:category/:name', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const {category, name} = req.params;
			if (!/^[\w.-]+$/.test(category) || !/^[\w.\-\u4e00-\u9fa5]+$/.test(name)) {
				return res.status(400).json({error: '非法文件名'});
			}
			const target = path.join(dir, 'public', category, name);
			if (!target.startsWith(path.join(dir, 'public'))) {
				return res.status(400).json({error: '越界'});
			}
			fs.rmSync(target, {force: true});
			const assets = await analyzeProject(dir, {force: true});
			res.json({ok: true, assets});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	// 素材静态访问（给界面预览缩略图）
	app.get('/api/projects/:id/file/*', (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const relPath = req.params[0] || '';
			const file = path.join(dir, 'public', relPath);
			if (!file.startsWith(path.join(dir, 'public'))) return res.status(400).end();
			if (!fs.existsSync(file)) return res.status(404).end();
			res.sendFile(file);
		} catch (e) {
			res.status(500).end();
		}
	});

	// 素材联系表（Agent 看图用）
	app.post('/api/projects/:id/contact-sheet', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const assets = await analyzeProject(dir);
			const outFile = path.join(dir, '.mandong', 'contact-sheet.png');
			const sheet = await buildContactSheet(dir, assets, outFile);
			if (!sheet) return res.json({sheet: null, empty: true});
			res.json({sheet: rel(dir, sheet)});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	// ================= 台词与配音 =================
	app.get('/api/projects/:id/voice', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const cfg = readVoiceConfig(dir);
			const {manifest, missing} = buildManifest(dir, {write: false});
			const [vs, profiles] = await Promise.all([voiceMod.health(), voiceMod.listProfiles()]);
			res.json({config: cfg, manifest, missing, voiceStudio: vs, profiles, cloud: voiceMod.cloudStatus()});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	app.put('/api/projects/:id/voice', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const cfg = req.body ?? {};
			writeJson(path.join(dir, 'voice.json'), cfg);
			const {manifest, missing} = buildManifest(dir);
			res.json({config: readVoiceConfig(dir), manifest, missing});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	app.post('/api/projects/:id/tts', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const force = !!req.body?.force;
			const only = req.body?.line;
			const vs = await voiceMod.health();
			if (!vs.ok && !voiceMod.cloudReady()) {
				return res.status(503).json({error: '配音引擎未就绪，请点击「启动配音引擎」稍等片刻，或在设置里配置云端配音。'});
			}
			const cfg = readVoiceConfig(dir);
			const targets = cfg.lines.filter((l) => !only || l.id === only);
			const results = [];
			for (const line of targets) {
				const voice = line.voice ?? cfg.characters?.[line.character]?.voice ?? 'default';
				const speed = line.speed ?? cfg.characters?.[line.character]?.speed ?? 1;
				try {
					const r = await voiceMod.synthLine(dir, {id: line.id, text: line.text, voice, speed, instruct: line.instruct, language: line.language, seed: line.seed}, {force});
					results.push({id: line.id, durationSec: r.durationSec, cached: r.cached});
				} catch (err) {
					results.push({id: line.id, error: String(err?.message ?? err)});
				}
			}
			const {manifest, missing} = buildManifest(dir);
			res.json({results, manifest, missing});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	// 试听单句（不落盘）
	app.post('/api/tts/preview', async (req, res) => {
		try {
			const {text, voice, speed} = req.body ?? {};
			if (!text) return res.status(400).json({error: '缺少 text'});
			const r = await voiceMod.synth({text, voice: voice ?? 'default', speed: speed ?? 1});
			res.set('Content-Type', 'audio/wav');
			res.send(r.buffer);
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	// 测试云端 TTS 连通性（用设置里暂存的参数，不必先保存）
	app.post('/api/voice/cloud-test', async (req, res) => {
		try {
			const {baseUrl, model, voice} = req.body ?? {};
			const savedKey = appSettings?.voice?.cloud?.apiKey ?? '';
			const apiKey = req.body?.apiKey || savedKey;
			const base = String(baseUrl ?? '').trim().replace(/\/$/, '');
			if (!base) return res.status(400).json({ok: false, message: '请先填写 Base URL'});
			if (!/^https?:\/\//i.test(base)) return res.status(400).json({ok: false, message: 'Base URL 需要以 http:// 或 https:// 开头'});
			const r = await fetch(base + '/audio/speech', {
				method: 'POST',
				headers: {'Content-Type': 'application/json', Authorization: `Bearer ${apiKey ?? ''}`},
				body: JSON.stringify({
					model: model || 'FunAudioLLM/CosyVoice2-0.5B',
					input: '你好，这是一次云端配音连通性测试。',
					voice: voice || 'FunAudioLLM/CosyVoice2-0.5B:alex',
					response_format: 'wav',
					speed: 1,
				}),
				signal: AbortSignal.timeout(60 * 1000),
			});
			if (!r.ok) {
				const msg = await r.text().catch(() => '');
				return res.json({ok: false, message: `HTTP ${r.status}${msg ? '：' + msg.slice(0, 200) : ''}`});
			}
			const buf = Buffer.from(await r.arrayBuffer());
			const dur = voiceMod.wavDuration(buf);
			res.json({ok: true, bytes: buf.length, durationSec: dur, message: `连接成功，返回 ${buf.length} 字节音频${dur ? `（约 ${dur} 秒）` : ''}`});
		} catch (e) {
			res.json({ok: false, message: '连接失败：' + String(e?.message ?? e)});
		}
	});

	// ================= 代码 =================
	app.get('/api/projects/:id/code', (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '');
			res.json({
				main: read(path.join(dir, 'src', 'Main.tsx')),
				root: read(path.join(dir, 'src', 'Root.tsx')),
				index: read(path.join(dir, 'src', 'index.tsx')),
				voice: read(path.join(dir, 'voice.json')),
				scenes: listScenes(dir),
			});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	const listScenes = (dir) => {
		const scenesDir = path.join(dir, 'src', 'scenes');
		if (!fs.existsSync(scenesDir)) return [];
		return fs
			.readdirSync(scenesDir)
			.filter((f) => f.endsWith('.tsx'))
			.map((f) => ({name: f, content: fs.readFileSync(path.join(scenesDir, f), 'utf8')}));
	};

	app.put('/api/projects/:id/code', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const {file, content} = req.body ?? {};
			// 只允许改白名单文件
			const allowed = ['src/Main.tsx', 'src/Root.tsx', 'src/index.tsx', 'voice.json'];
			if (!file || !allowed.includes(file)) {
				return res.status(400).json({error: '不允许修改该文件'});
			}
			const target = path.join(dir, file);
			mkdirp(path.dirname(target));
			fs.writeFileSync(target, content, 'utf8');
			// voice.json 变更要重建时间轴
			if (file === 'voice.json') {
				buildManifest(dir);
			}
			const check = typecheck(dir);
			res.json({ok: true, check});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	app.put('/api/projects/:id/code/scene', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const {name, content} = req.body ?? {};
			if (!name || !/^[\w-]+\.tsx$/.test(name)) {
				return res.status(400).json({error: '非法场景文件名'});
			}
			const target = path.join(dir, 'src', 'scenes', name);
			mkdirp(path.dirname(target));
			fs.writeFileSync(target, content ?? '', 'utf8');
			const check = typecheck(dir);
			res.json({ok: true, check});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	app.delete('/api/projects/:id/code/scene/:name', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const {name} = req.params;
			if (!/^[\w-]+\.tsx$/.test(name)) return res.status(400).json({error: '非法文件名'});
			fs.rmSync(path.join(dir, 'src', 'scenes', name), {force: true});
			res.json({ok: true});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	// ================= 检查 / 预览编译 =================
	app.post('/api/projects/:id/check', (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			res.json(typecheck(dir));
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	app.post('/api/projects/:id/compile', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const outFile = path.join(dir, '.mandong', 'preview.js');
			const r = await compilePreview(dir, outFile);
			res.json({ok: true, outFile: rel(dir, r.outFile), bytes: r.bytes, warnings: r.warnings});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	// 预览模块：返回编译后的 ESM，供 @remotion/player 加载
	app.get('/api/projects/:id/preview.js', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const outFile = path.join(dir, '.mandong', 'preview.js');
			if (!fs.existsSync(outFile)) {
				await compilePreview(dir, outFile);
			}
			res.set('Content-Type', 'application/javascript');
			res.send(fs.readFileSync(outFile, 'utf8'));
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	// ================= 渲染 =================
	app.get('/api/projects/:id/render/info', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const {manifest, config} = buildManifest(dir, {write: false});
			res.json({
				width: config.width,
				height: config.height,
				fps: manifest.fps,
				totalFrames: manifest.totalFrames,
				durationSec: Number((manifest.totalFrames / manifest.fps).toFixed(2)),
			});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	// 渲染状态（内存中记录，供进度轮询）
	const renderJobs = new Map();

	app.post('/api/projects/:id/render', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const outFile = path.join(dir, 'out', 'video.mp4');
			const scale = Number(req.body?.scale ?? 1);
			const jobId = `${req.params.id}-${Date.now()}`;
			renderJobs.set(jobId, {status: 'running', pct: 0, startedAt: Date.now()});

			res.json({jobId});

			// 异步渲染
			(async () => {
				try {
					const r = await renderMod.renderVideo(dir, {
						out: outFile,
						scale,
						onProgress: (p) => {
							const job = renderJobs.get(jobId);
							if (job) job.pct = p.pct;
						},
					});
					renderJobs.set(jobId, {status: 'done', pct: 100, ...r});
				} catch (e) {
					renderJobs.set(jobId, {status: 'error', error: String(e?.message ?? e)});
				}
			})();
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	app.get('/api/render/:jobId', (req, res) => {
		const job = renderJobs.get(req.params.jobId);
		if (!job) return res.status(404).json({error: '任务不存在'});
		res.json(job);
	});

	app.get('/api/projects/:id/video', (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const file = path.join(dir, 'out', 'video.mp4');
			if (!fs.existsSync(file)) return res.status(404).json({error: '还没有成片'});
			res.sendFile(file);
		} catch (e) {
			res.status(500).end();
		}
	});

	// ================= 抽帧自检 =================
	app.post('/api/projects/:id/sheet', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const n = Number(req.body?.n ?? 8);
			const r = await renderMod.renderSheet(dir, {n});
			res.json({outFile: rel(dir, r.outFile), frames: r.frames});
		} catch (e) {
			res.status(500).json({error: String(e.message)});
		}
	});

	app.get('/api/projects/:id/sheet.jpg', async (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			const file = path.join(dir, '.mandong', 'shots', 'sheet.jpg');
			if (!fs.existsSync(file)) return res.status(404).end();
			res.sendFile(file);
		} catch {
			res.status(500).end();
		}
	});

	// ================= Agent 流式对话 =================
	app.get('/api/agent/status', async (_req, res) => {
		const eff = settingsMod.resolveAgentConfig(appSettings);
		const available = await codexAvailable(eff.codexBin);
		const bin = findCodex(eff.codexBin);
		const [vs] = await Promise.all([voiceMod.health()]);
		res.json({available, bin, source: eff.source, baseUrl: eff.baseUrl, model: eff.model, voiceStudio: vs});
	});

	// —— 对话历史（按工程落盘到 .mandong/chat.json，重开软件后还能看到） ——
	const chatFile = (dir) => path.join(dir, '.mandong', 'chat.json');
	const loadChat = (dir) => {
		const list = readJson(chatFile(dir), []);
		return (Array.isArray(list) ? list : []).map((e) =>
			e && e.role === 'tool' && e.status === 'running' ? {...e, status: 'done'} : e,
		);
	};
	const saveChat = (dir, list) => {
		try {
			writeJson(chatFile(dir), list.slice(-300));
		} catch {
			/* ignore */
		}
	};

	app.get('/api/projects/:id/chat', (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			res.json({entries: loadChat(dir)});
		} catch (e) {
			res.status(500).json({error: String(e?.message ?? e)});
		}
	});

	app.post('/api/projects/:id/agent/stop', (req, res) => {
		try {
			const dir = projectPath(req.params.id);
			res.json({ok: stopAgent(dir)});
		} catch (e) {
			res.status(500).json({error: String(e?.message ?? e)});
		}
	});

	app.post('/api/projects/:id/agent', async (req, res) => {
		let heartbeat = null;
		let history = null;
		let dir = null;
		const saveNow = () => {
			if (dir && history) saveChat(dir, history);
		};
		try {
			dir = projectPath(req.params.id);
			const {message, images = []} = req.body ?? {};
			if (!message) return res.status(400).json({error: '缺少 message'});
			if (isAgentRunning(dir)) {
				return res.status(409).json({error: '这个工程的 Agent 还在运行，请等它完成或先点「停止」'});
			}

			// SSE 流式响应
			res.set({
				'Content-Type': 'text/event-stream; charset=utf-8',
				'Cache-Control': 'no-cache',
				Connection: 'keep-alive',
				'X-Accel-Buffering': 'no',
			});
			res.flushHeaders?.();
			const send = (evt) => res.write(`data: ${JSON.stringify(evt)}\n\n`);
			// 心跳：长时间工具执行时保持连接不断开
			heartbeat = setInterval(() => {
				try {
					res.write(': ping\n\n');
				} catch {
					/* ignore */
				}
			}, 15000);

			// 组装完整提示词：工程上下文 + 用户消息
			const profiles = await voiceMod.listProfiles().catch(() => []);
			const prompt = buildAgentPrompt(dir, message, profiles);

			history = loadChat(dir);
			history.push({id: `u${Date.now().toString(36)}`, role: 'user', content: message});
			saveNow();

			send({type: 'start'});
			await runAgent({
				cwd: dir,
				prompt,
				images,
				agentConfig: settingsMod.resolveAgentConfig(appSettings),
				onEvent: (evt) => {
					send(evt);
					if (evt.type === 'text' && evt.text) {
						history.push({id: `a${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`, role: 'assistant', content: evt.text});
					} else if (evt.type === 'tool' && evt.command) {
						history.push({
							id: `t${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
							role: 'tool',
							content: evt.command,
							status: evt.done ? (evt.ok === false ? 'fail' : 'done') : 'running',
							commandId: evt.id,
						});
					} else if (evt.type === 'tool_done') {
						const hit = [...history].reverse().find((h) => h.role === 'tool' && h.commandId && h.commandId === evt.id);
						if (hit) hit.status = evt.ok ? 'done' : 'fail';
					} else if (evt.type === 'error') {
						history.push({id: `e${Date.now().toString(36)}`, role: 'error', content: evt.message ?? '出错'});
					}
					saveNow();
				},
			});
			saveNow();
			send({type: 'end'});
			res.end();
		} catch (e) {
			try {
				res.write(`data: ${JSON.stringify({type: 'error', message: String(e.message)})}\n\n`);
				res.end();
			} catch {
				/* ignore */
			}
		} finally {
			if (heartbeat) clearInterval(heartbeat);
			saveNow();
		}
	});

	const buildAgentPrompt = (dir, message, profiles = []) => {
		// 让 Agent 知道自己在哪个工程、有什么素材、约定是什么
		const meta = projectMeta(dir);
		const cfg = readVoiceConfig(dir);
		const assets = readJson(path.join(dir, '.mandong', 'assets.json'), {}) ?? {};
		const assetList = Object.keys(assets).slice(0, 60).join(', ') || '（还没有素材）';
		const mjPath = path.join(toolsDir, 'mj.mjs');
		const cloud = voiceMod.cloudStatus();
		const voiceList = profiles.length
			? profiles.map((p) => `${p.id}（${p.name}${p.kind === 'clone' ? '，克隆音色' : ''}）`).join('；')
			: cloud.configured
				? '（本地引擎暂无音色，配音将走云端 TTS；characters.<角色>.voice 留空用默认音色）'
				: '（暂无已配置音色，可留空用默认音色）';
		return [
			`你是「漫动 Studio」的视频制作 Agent。你在工程「${meta.name ?? '未命名'}」里工作。`,
			`当前可用素材：${assetList}`,
			`视频规格：${cfg.width ?? 1920}x${cfg.height ?? 1080} @ ${cfg.fps ?? 30}fps。`,
			`可用音色（voice.json 里 characters.<角色>.voice 只能填这些 id，或留空用默认）：${voiceList}`,
			`请严格遵守工程里的 AGENTS.md 工作规范（已放在工程根目录，请先读它）。`,
			`工作流程：mj info 看素材 → 写 voice.json 台词 → mj tts 配音 → 写 src/Main.tsx → mj check → mj sheet 抽帧自检 → 简要汇报。`,
			`mj 命令等价于：node "${mjPath}" --project "${dir}" <子命令>`,
			`配音通道：${cloud.mode === 'cloud' ? '云端 TTS' : cloud.configured ? '本地 VoiceStudio 优先，不可用时自动切换云端 TTS' : `本地 VoiceStudio（${(process.env.VOICESTUDIO_URL || 'http://127.0.0.1:3900').replace(/\/$/, '')}，已由软件托管）`}，直接执行 mj tts 即可，无需手动启动。`,
			``,
			`—— 用户需求 ——`,
			message,
		].join('\n');
	};

	// ================= 配音引擎（内置托管 VoiceStudio 内核） =================
	const runtimeSnapshot = async () => {
		const activeProject = voiceStudioMod.findRuntimeProject()?.project ?? null;
		const hint = appSettings.voice.runtimePath || activeProject;
		const info = voiceRuntimeMod.runtimeInfo(dataDir, hint, activeProject);
		let externalBytes = null;
		if (!info.own.exists && info.external) {
			const sz = await voiceRuntimeMod.dirSize(info.external.root);
			externalBytes = sz.bytes;
		}
		return {...info, externalBytes};
	};

	app.get('/api/voice/status', async (_req, res) => {
		const [h, vs, runtime] = await Promise.all([
			voiceStudioMod.voiceHealth(),
			voiceMod.health(),
			runtimeSnapshot(),
		]);
		res.json({
			...h,
			ok: h.ok || vs.ok,
			exe: voiceStudioMod.findVoiceStudioExe(),
			runtime: runtime.activeProject,
			runtimeInfo: runtime,
			managed: voiceStudioMod.managedInfo(),
		});
	});

	// 配音运行环境独立性：状态 / 一键复制到漫动自己的数据目录
	app.get('/api/voice/runtime', async (_req, res) => {
		try {
			res.json({ok: true, runtime: await runtimeSnapshot(), job: voiceRuntimeMod.runtimeCopyJob()});
		} catch (e) {
			res.status(500).json({ok: false, error: String(e?.message ?? e)});
		}
	});

	app.post('/api/voice/runtime/independent', async (_req, res) => {
		try {
			const cur = await runtimeSnapshot();
			if (cur.own.exists) {
				return res.json({ok: true, already: true, runtime: cur, job: voiceRuntimeMod.runtimeCopyJob()});
			}
			// 复制前先停掉本软件托管的引擎；若仍有引擎在跑（比如 VoiceStudio 桌面程序开着），先让用户关闭
			const h = await voiceStudioMod.voiceHealth();
			if (h.ok) {
				voiceStudioMod.stopManagedEngine();
				await sleep(1500);
				const again = await voiceStudioMod.voiceHealth();
				if (again.ok) {
					return res.status(409).json({
						ok: false,
						error: '检测到配音引擎仍在运行（可能是 VoiceStudio 桌面程序开着）。请先关闭它，再点一次「复制到漫动目录」。',
					});
				}
			}
			const hint = appSettings.voice.runtimePath || voiceStudioMod.findRuntimeProject()?.project;
			const j = await voiceRuntimeMod.startRuntimeCopy(dataDir, {hintProject: hint});
			if (j.status === 'error') return res.status(400).json({ok: false, error: j.error});
			// 复制完成后：把运行目录写入设置，并在后台把引擎重新拉起来
			(async () => {
				for (let i = 0; i < 3600; i++) {
					await sleep(1000);
					const cur2 = voiceRuntimeMod.runtimeCopyJob();
					if (cur2.status === 'copying') continue;
					if (cur2.status === 'done') {
						try {
							appSettings = settingsMod.saveSettings(dataDir, {
								voice: {runtimePath: voiceRuntimeMod.ownProjectDir(dataDir)},
							});
							settingsMod.applyVoiceEnv(appSettings);
							if (appSettings.voice.autoStart !== false) {
								const r = await voiceStudioMod.ensureVoiceEngine();
								if (r.ok) console.log(`[mandong] 已切换到独立配音运行环境 ${r.url}`);
							}
						} catch (e) {
							console.warn('[mandong] 切换独立运行环境失败:', e?.message ?? e);
						}
					}
					break;
				}
			})().catch(() => {});
			res.json({ok: true, job: j, runtime: await runtimeSnapshot()});
		} catch (e) {
			res.status(500).json({ok: false, error: String(e?.message ?? e)});
		}
	});

	app.get('/api/voice/runtime/independent/status', async (_req, res) => {
		try {
			res.json({ok: true, job: voiceRuntimeMod.runtimeCopyJob(), runtime: await runtimeSnapshot()});
		} catch (e) {
			res.status(500).json({ok: false, error: String(e?.message ?? e)});
		}
	});

	// ================= 内置配音运行时（随包分发，首启部署） =================
	app.get('/api/voice/bundle', async (_req, res) => {
		try {
			res.json({
				ok: true,
				bundle: voiceBundleMod.bundleStatus(dataDir),
				job: voiceBundleMod.bundleDeployJob(),
				runtime: await runtimeSnapshot(),
			});
		} catch (e) {
			res.status(500).json({ok: false, error: String(e?.message ?? e)});
		}
	});

	app.post('/api/voice/bundle/deploy', async (_req, res) => {
		try {
			const j = await voiceBundleMod.startBundleDeploy(dataDir);
			if (j.status === 'error') return res.status(400).json({ok: false, error: j.error});
			// 部署完成后：把运行目录写入设置并自动拉起引擎
			(async () => {
				for (let i = 0; i < 7200; i++) {
					await sleep(1000);
					const cur = voiceBundleMod.bundleDeployJob();
					if (cur.status === 'extracting' || cur.status === 'patching') continue;
					if (cur.status === 'done') {
						try {
							appSettings = settingsMod.saveSettings(dataDir, {
								voice: {runtimePath: voiceRuntimeMod.ownProjectDir(dataDir)},
							});
							settingsMod.applyVoiceEnv(appSettings);
							if (appSettings.voice.autoStart !== false) {
								const r = await voiceStudioMod.ensureVoiceEngine();
								if (r.ok) console.log(`[mandong] 内置配音引擎已就绪 ${r.url}`);
							}
						} catch (e) {
							console.warn('[mandong] 部署后启动配音引擎失败:', e?.message ?? e);
						}
					}
					break;
				}
			})().catch(() => {});
			res.json({ok: true, job: j, bundle: voiceBundleMod.bundleStatus(dataDir)});
		} catch (e) {
			res.status(500).json({ok: false, error: String(e?.message ?? e)});
		}
	});

	app.post('/api/voice/start', async (_req, res) => {
		try {
			const r = await voiceStudioMod.ensureVoiceEngine();
			res.json(r);
		} catch (e) {
			res.status(500).json({ok: false, error: String(e?.message ?? e)});
		}
	});

	// ================= 环境自检 =================
	app.get('/api/health', async (_req, res) => {
		const effAgent = settingsMod.resolveAgentConfig(appSettings);
		const [vs, agent] = await Promise.all([voiceMod.health(), codexAvailable(effAgent.codexBin)]);
		res.json({
			ok: true,
			version: appVersion,
			dataDir,
			voiceStudio: {...vs, exe: voiceStudioMod.findVoiceStudioExe()},
			agent: {
				available: agent,
				bin: findCodex(effAgent.codexBin),
				source: effAgent.source,
				baseUrl: effAgent.baseUrl,
				model: effAgent.model,
			},
			remotion: fs.existsSync(path.join(appNodeModules, 'remotion')),
			sdk: fs.existsSync(path.join(appNodeModules, '@mandong', 'sdk')),
		});
	});

	// ================= 应用设置（AI Agent 的 API / 配音引擎） =================
	const settingsPayload = () => ({...settingsMod.settingsView(dataDir), version: appVersion});

	app.get('/api/settings', (_req, res) => {
		try {
			res.json(settingsPayload());
		} catch (e) {
			res.status(500).json({error: String(e?.message ?? e)});
		}
	});

	app.put('/api/settings', (req, res) => {
		try {
			const body = req.body ?? {};
			const patch = {agent: {}, voice: {}};
			const a = body.agent ?? {};
			if (typeof a.mode === 'string' && ['inherit', 'custom'].includes(a.mode)) patch.agent.mode = a.mode;
			for (const k of ['provider', 'baseUrl', 'model', 'wireApi', 'reasoningEffort', 'codexBin']) {
				if (typeof a[k] === 'string') patch.agent[k] = a[k];
			}
			if (typeof a.apiKey === 'string' && a.apiKey.trim()) patch.agent.apiKey = a.apiKey.trim();
			if (a.clearApiKey === true) patch.agent.apiKey = '';

			const v = body.voice ?? {};
			for (const k of ['url', 'runtimePath', 'exePath', 'hfEndpoint']) {
				if (typeof v[k] === 'string') patch.voice[k] = v[k];
			}
			if (typeof v.apiKey === 'string' && v.apiKey.trim()) patch.voice.apiKey = v.apiKey.trim();
			if (v.clearApiKey === true) patch.voice.apiKey = '';
			if (typeof v.autoStart === 'boolean') patch.voice.autoStart = v.autoStart;
			const c = v.cloud;
			if (c && typeof c === 'object') {
				const pc = {};
				if (['auto', 'cloud', 'local'].includes(c.mode)) pc.mode = c.mode;
				for (const k of ['baseUrl', 'model', 'voice']) {
					if (typeof c[k] === 'string') pc[k] = c[k];
				}
				if (typeof c.apiKey === 'string' && c.apiKey.trim()) pc.apiKey = c.apiKey.trim();
				if (c.clearApiKey === true) pc.apiKey = '';
				patch.voice.cloud = pc;
			}

			appSettings = settingsMod.saveSettings(dataDir, patch);
			settingsMod.applyVoiceEnv(appSettings);
			res.json(settingsPayload());
		} catch (e) {
			res.status(500).json({error: String(e?.message ?? e)});
		}
	});

	// 测试 Agent 的 API 是否能连通
	app.post('/api/settings/agent/test', async (req, res) => {
		try {
			const b = req.body ?? {};
			const eff = settingsMod.resolveAgentConfig(appSettings);
			const baseUrl = typeof b.baseUrl === 'string' && b.baseUrl.trim() ? b.baseUrl.trim() : eff.baseUrl;
			const apiKey = typeof b.apiKey === 'string' && b.apiKey.trim() ? b.apiKey.trim() : appSettings.agent.apiKey || eff.apiKey;
			res.json(await settingsMod.testAgentConnection({baseUrl, apiKey}));
		} catch (e) {
			res.status(500).json({ok: false, message: String(e?.message ?? e)});
		}
	});

	// —— 配音引擎的 VoiceStudio 原生设置（代理到本机配音服务） ——
	const voiceRequest = async (p, {method = 'GET', body} = {}) => {
		const base = (process.env.VOICESTUDIO_URL || 'http://127.0.0.1:3900').replace(/\/$/, '');
		const headers = {'Content-Type': 'application/json'};
		if (process.env.VOICESTUDIO_API_KEY) headers.Authorization = `Bearer ${process.env.VOICESTUDIO_API_KEY}`;
		const r = await fetch(base + p, {
			method,
			headers,
			body: body === undefined ? undefined : JSON.stringify(body),
			signal: AbortSignal.timeout(10000),
		});
		const text = await r.text();
		let json = null;
		try {
			json = JSON.parse(text);
		} catch {
			/* ignore */
		}
		if (!r.ok) {
			const detail = json?.detail ?? json?.error ?? text.slice(0, 160);
			throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
		}
		return json ?? {};
	};

	app.get('/api/voice/settings', async (_req, res) => {
		try {
			const h = await voiceStudioMod.voiceHealth();
			if (!h.ok) return res.json({ok: false, error: h.error || '配音引擎未就绪'});
			const safe = async (p) => {
				try {
					return await voiceRequest(p);
				} catch {
					return null;
				}
			};
			const [profile, device, mirror, token, modelsDir, history, engines] = await Promise.all([
				safe('/api/settings/performance-profile'),
				safe('/api/settings/compute-device'),
				safe('/api/settings/hf-mirror'),
				safe('/api/settings/hf-token/state'),
				safe('/api/settings/storage/models-dir'),
				safe('/api/settings/history-retention'),
				safe('/engines/tts'),
			]);
			res.json({
				ok: true,
				profile,
				device,
				mirror,
				token,
				modelsDir,
				history,
				engines: engines
					? {
						active: engines.active,
						activeModel: engines.active_model,
						backends: (engines.backends ?? []).map((b) => ({
							id: b.id,
							displayName: b.display_name,
							available: b.available,
							supportsCloning: b.supports_cloning,
						})),
					}
					: null,
			});
		} catch (e) {
			res.status(500).json({ok: false, error: String(e?.message ?? e)});
		}
	});

	app.put('/api/voice/settings', async (req, res) => {
		try {
			const b = req.body ?? {};
			const out = {};
			if (typeof b.profile === 'string' && b.profile) {
				out.profile = await voiceRequest('/api/settings/performance-profile', {method: 'PUT', body: {tier: b.profile}});
			}
			if (typeof b.device === 'string' && b.device) {
				out.device = await voiceRequest('/api/settings/compute-device', {method: 'PUT', body: {value: b.device}});
			}
			if (b.mirror && typeof b.mirror === 'object') {
				out.mirror = await voiceRequest('/api/settings/hf-mirror', {
					method: 'PUT',
					body: {mode: b.mirror.mode === 'auto' ? 'auto' : 'manual', url: String(b.mirror.url ?? '')},
				});
			}
			if (typeof b.hfToken === 'string' && b.hfToken.trim()) {
				out.token = await voiceRequest('/api/settings/hf-token', {method: 'POST', body: {token: b.hfToken.trim()}});
			}
			if (b.clearHfToken === true) {
				out.token = await voiceRequest('/api/settings/hf-token', {method: 'DELETE'});
			}
			if (b.historyRetention !== undefined && b.historyRetention !== null && b.historyRetention !== '') {
				out.history = await voiceRequest('/api/settings/history-retention', {
					method: 'PUT',
					body: {cap: Number(b.historyRetention)},
				});
			}
			res.json({ok: true, ...out});
		} catch (e) {
			res.status(400).json({ok: false, error: String(e?.message ?? e)});
		}
	});

	// ================= 音色克隆（上传原音频复刻音色） =================
	const voiceBaseUrl = () => (process.env.VOICESTUDIO_URL || 'http://127.0.0.1:3900').replace(/\/$/, '');
	const voiceAuthHeaders = () => {
		const h = {};
		if (process.env.VOICESTUDIO_API_KEY) h.Authorization = `Bearer ${process.env.VOICESTUDIO_API_KEY}`;
		return h;
	};
	const parseErrDetail = (text, json) => {
		const detail = json?.detail ?? json?.error ?? text.slice(0, 300);
		return typeof detail === 'string' ? detail : JSON.stringify(detail);
	};

	// 音色列表（含克隆音色）
	app.get('/api/voice/profiles', async (_req, res) => {
		try {
			res.json({ok: true, profiles: await voiceMod.listProfiles()});
		} catch (e) {
			res.status(500).json({ok: false, error: String(e?.message ?? e), profiles: []});
		}
	});

	// 上传一段原音频 → 在配音引擎里创建「克隆音色」档案
	app.post('/api/voice/clone', upload.single('audio'), async (req, res) => {
		try {
			const h = await voiceStudioMod.voiceHealth();
			if (!h.ok) {
				return res.status(503).json({error: '配音引擎未就绪，请先启动配音引擎，等它就绪后再克隆音色。'});
			}
			const file = req.file;
			if (!file || !file.buffer?.length) return res.status(400).json({error: '请先选择一段原音频（wav / mp3 / m4a / flac / ogg）'});
			const name = String(req.body?.name ?? '').trim().slice(0, 40) || '我的音色';
			const refText = String(req.body?.refText ?? '').trim().slice(0, 2000);
			const language = String(req.body?.language ?? '').trim() || 'Auto';

			const fd = new FormData();
			fd.append('name', name);
			fd.append('kind', 'clone');
			fd.append('ref_text', refText);
			fd.append('language', language);
			const original = path.basename(file.originalname || 'reference.wav');
			const blob = new Blob([file.buffer], {type: file.mimetype || 'application/octet-stream'});
			fd.append('ref_audio', blob, original);

			// 首次克隆需要转录参考音频，给足时间
			const r = await fetch(voiceBaseUrl() + '/profiles', {
				method: 'POST',
				headers: voiceAuthHeaders(),
				body: fd,
				signal: AbortSignal.timeout(300000),
			});
			const text = await r.text();
			let json = null;
			try {
				json = JSON.parse(text);
			} catch {
				/* ignore */
			}
			if (!r.ok) {
				let detail = parseErrDetail(text, json);
				if (/reference transcription|speech-to-text/i.test(detail)) {
					detail = '本机未安装语音识别模型，无法自动识别音频内容，请填写「参考文本」（原音频里逐字说的那句话）后再克隆。';
				}
				return res.status(400).json({error: `克隆失败：${detail}`});
			}
			const p = json ?? {};
			const audioUrl = p.audio_url ? voiceBaseUrl() + p.audio_url : null;
			res.json({
				ok: true,
				profile: {
					id: p.id,
					name: p.name,
					kind: p.kind ?? 'clone',
					language: p.language ?? language,
					refText: p.ref_text ?? refText,
					audioUrl,
				},
			});
		} catch (e) {
			const msg = String(e?.message ?? e);
			res.status(500).json({
				error: /aborted|timeout/i.test(msg) ? '克隆超时：音频可能过长，或引擎正在加载模型，请稍后重试' : `克隆失败：${msg}`,
			});
		}
	});

	// 重命名音色
	app.put('/api/voice/profiles/:id', async (req, res) => {
		try {
			const name = String(req.body?.name ?? '').trim().slice(0, 40);
			if (!name) return res.status(400).json({error: '音色名称不能为空'});
			const out = await voiceRequest(`/profiles/${encodeURIComponent(req.params.id)}`, {
				method: 'PUT',
				body: {name},
			});
			res.json({ok: true, profile: {id: out?.id ?? req.params.id, name: out?.name ?? name}});
		} catch (e) {
			res.status(400).json({error: String(e?.message ?? e)});
		}
	});

	// 删除音色（从配音引擎里移除该音色档案）
	app.delete('/api/voice/profiles/:id', async (req, res) => {
		try {
			await voiceRequest(`/profiles/${encodeURIComponent(req.params.id)}`, {method: 'DELETE'});
			res.json({ok: true});
		} catch (e) {
			res.status(400).json({error: String(e?.message ?? e)});
		}
	});

	// ================= 模型许可确认（VoiceStudio Model Catalogue 门控） =================
	// 非商业类模型（如 k2-fsa/OmniVoice）首次使用需本地确认许可，否则 TTS 返回 403
	// model_licence_required。这里提供查询与接受两条代理（本机回环即管理员）。
	const licenceRepo = (v) => String(v ?? '').trim().replace(/^\/+|\/+$/g, '');

	app.get('/api/voice/licence', async (req, res) => {
		try {
			const repo = licenceRepo(req.query.repo) || 'k2-fsa/OmniVoice';
			const h = await voiceStudioMod.voiceHealth();
			if (!h.ok) return res.json({ok: false, error: '配音引擎未就绪'});
			const enc = repo.split('/').map(encodeURIComponent).join('/');
			const status = await voiceRequest(`/models/licenses/acceptance/${enc}`);
			res.json({ok: true, ...status});
		} catch (e) {
			res.status(400).json({ok: false, error: String(e?.message ?? e)});
		}
	});

	app.post('/api/voice/licence/accept', async (req, res) => {
		try {
			const repo = licenceRepo(req.body?.repo) || 'k2-fsa/OmniVoice';
			const h = await voiceStudioMod.voiceHealth();
			if (!h.ok) return res.status(503).json({ok: false, error: '配音引擎未就绪，等启动完成后再试'});
			const enc = repo.split('/').map(encodeURIComponent).join('/');
			const status = await voiceRequest(`/models/licenses/acceptance/${enc}`);
			if (!status.required || status.accepted) return res.json({ok: true, ...status});
			const out = await voiceRequest('/models/licenses/accept', {
				method: 'POST',
				body: {repo_id: repo, fingerprint: status.fingerprint, accepted: true},
			});
			// 接受 OmniVoice 时顺带处理回退 tokenizer：运行时快照缺 audio_tokenizer/，
			// 加载器会改用 eustlb/higgs-audio-v2-tokenizer（unknown 分类，默认门控），
			// 不一起接受的话第一次配音会在加载阶段再撞一次 403。
			if (repo.casefold() === 'k2-fsa/omnivoice') {
				try {
					const fb = 'eustlb/higgs-audio-v2-tokenizer';
					const fbEnc = fb.split('/').map(encodeURIComponent).join('/');
					const s = await voiceRequest(`/models/licenses/acceptance/${fbEnc}`);
					if (s.required && !s.accepted) {
						await voiceRequest('/models/licenses/accept', {
							method: 'POST',
							body: {repo_id: fb, fingerprint: s.fingerprint, accepted: true},
						});
					}
				} catch {
					/* 回退仓不存在或未用到时静默跳过 */
				}
			}
			res.json({ok: true, ...out});
		} catch (e) {
			res.status(400).json({ok: false, error: String(e?.message ?? e)});
		}
	});

	// 重启由本软件托管的配音引擎（改完计算设备等设置后使用）
	app.post('/api/voice/restart', async (_req, res) => {
		try {
			voiceStudioMod.stopManagedEngine();
			await new Promise((r) => setTimeout(r, 1500));
			const r = await voiceStudioMod.ensureVoiceEngine();
			res.json(r);
		} catch (e) {
			res.status(500).json({ok: false, error: String(e?.message ?? e)});
		}
	});

	// —— 启动 ——
	await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
	const actualPort = server.address().port;

	// 软件启动后自动在后台拉起配音引擎（无需用户单独打开 VoiceStudio）；可在设置里关闭
	if (appSettings.voice.autoStart !== false) {
		voiceStudioMod
			.ensureVoiceEngine()
			.then((r) => {
				if (r.ok) console.log(`[mandong] 配音引擎已就绪 ${r.url}${r.launched ? '（本次自动启动）' : ''}`);
				else console.warn(`[mandong] 配音引擎未就绪：${r.error}`);
			})
			.catch(() => {});
	}

	return {
		server,
		port: actualPort,
		dataDir,
		appRoot,
		appNodeModules,
		stopVoice: () => voiceStudioMod.stopManagedEngine(),
	};
};
