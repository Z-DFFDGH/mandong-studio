// 应用设置：Agent（模型 / API）与配音引擎（VoiceStudio）配置
// 存在 dataDir/settings.json；未配置的项回退到本机 ~/.codex 与环境变量。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export const DEFAULT_SETTINGS = {
	agent: {
		// inherit = 沿用本机 ~/.codex 的配置；custom = 使用本软件里配置的 API
		mode: 'inherit',
		provider: 'deepseek',
		baseUrl: 'https://api.deepseek.com',
		apiKey: '',
		model: 'deepseek-flash',
		wireApi: 'responses',
		reasoningEffort: 'high',
		codexBin: '',
	},
	voice: {
		url: 'http://127.0.0.1:3900',
		apiKey: '',
		autoStart: true,
		runtimePath: '',
		exePath: '',
		// 模型下载源（HuggingFace 镜像）：内置引擎首次下载配音模型时使用
		hfEndpoint: 'https://hf-mirror.com',
		// 云端 TTS（OpenAI 兼容 /audio/speech 接口）：本地引擎不可用时的备用配音通道
		cloud: {
			// auto = 本地引擎优先、云端兜底；cloud = 仅云端；local = 仅本地
			mode: 'auto',
			baseUrl: 'https://api.siliconflow.cn/v1',
			apiKey: '',
			model: 'FunAudioLLM/CosyVoice2-0.5B',
			voice: 'FunAudioLLM/CosyVoice2-0.5B:alex',
		},
	},
};

const settingsFile = (dataDir) => path.join(dataDir, 'settings.json');

const clone = (v) => JSON.parse(JSON.stringify(v));

/** 把补丁合并进设置（只合并已知字段，忽略 null/undefined；voice.cloud 做子对象深合并） */
const mergeSettings = (base, patch) => {
	const next = clone(base);
	for (const section of ['agent', 'voice']) {
		const p = patch?.[section];
		if (!p || typeof p !== 'object') continue;
		for (const [k, v] of Object.entries(p)) {
			if (!(k in next[section])) continue;
			if (v === undefined || v === null) continue;
			if (k === 'cloud' && v && typeof v === 'object' && !Array.isArray(v)) {
				const cur = next[section].cloud ?? {};
				next[section].cloud = {...cur};
				for (const [ck, cv] of Object.entries(v)) {
					if (!(ck in cur) || cv === undefined || cv === null) continue;
					next[section].cloud[ck] = typeof cv === 'string' ? cv.trim() : cv;
				}
				continue;
			}
			next[section][k] = typeof v === 'string' ? v.trim() : v;
		}
	}
	return next;
};

export const loadSettings = (dataDir) => {
	const fresh = clone(DEFAULT_SETTINGS);
	let file = null;
	try {
		file = JSON.parse(fs.readFileSync(settingsFile(dataDir), 'utf8'));
	} catch {
		file = null;
	}
	// 首次运行：把环境变量里的配音服务地址继承进来（方便开发 / 多端口）
	if (!file && process.env.VOICESTUDIO_URL) {
		fresh.voice.url = process.env.VOICESTUDIO_URL;
	}
	const merged = mergeSettings(fresh, file ?? {});
	if (!merged.voice.url) merged.voice.url = DEFAULT_SETTINGS.voice.url;
	return merged;
};

export const saveSettings = (dataDir, patch) => {
	const current = loadSettings(dataDir);
	const next = mergeSettings(current, patch);
	try {
		fs.mkdirSync(dataDir, {recursive: true});
		fs.writeFileSync(settingsFile(dataDir), JSON.stringify(next, null, 2) + '\n', 'utf8');
	} catch (e) {
		throw new Error('保存设置失败：' + (e?.message ?? e));
	}
	return next;
};

/** 把设置同步到环境变量：服务端与它拉起的 mj / Agent 子进程都会读到 */
export const applyVoiceEnv = (settings) => {
	const v = settings.voice ?? {};
	if (v.url) process.env.VOICESTUDIO_URL = v.url.replace(/\/$/, '');
	if (v.apiKey) process.env.VOICESTUDIO_API_KEY = v.apiKey;
	else delete process.env.VOICESTUDIO_API_KEY;
	if (v.runtimePath) process.env.VOICESTUDIO_RUNTIME = v.runtimePath;
	else delete process.env.VOICESTUDIO_RUNTIME;
	if (v.exePath) process.env.VOICESTUDIO_EXE = v.exePath;
	else delete process.env.VOICESTUDIO_EXE;
	if (v.hfEndpoint) process.env.HF_ENDPOINT = v.hfEndpoint;
	else process.env.HF_ENDPOINT = 'https://hf-mirror.com';
	const cloud = v.cloud ?? {};
	const cloudEnabled = cloud.mode !== 'local' && cloud.baseUrl && cloud.apiKey;
	if (cloudEnabled) {
		process.env.VOICE_CLOUD_MODE = cloud.mode || 'auto';
		process.env.VOICE_CLOUD_URL = String(cloud.baseUrl).trim().replace(/\/$/, '');
		process.env.VOICE_CLOUD_API_KEY = cloud.apiKey;
		if (cloud.model) process.env.VOICE_CLOUD_MODEL = cloud.model;
		if (cloud.voice) process.env.VOICE_CLOUD_VOICE = cloud.voice;
	} else {
		delete process.env.VOICE_CLOUD_MODE;
		delete process.env.VOICE_CLOUD_URL;
		delete process.env.VOICE_CLOUD_API_KEY;
		delete process.env.VOICE_CLOUD_MODEL;
		delete process.env.VOICE_CLOUD_VOICE;
	}
};

/** API Key 打码，只用于界面展示，不返回明文 */
export const maskKey = (key) => {
	const k = String(key ?? '');
	if (!k) return '';
	if (k.length <= 10) return k.slice(0, 2) + '••••';
	return k.slice(0, 5) + '…' + k.slice(-4);
};

const unquote = (s) => {
	const t = String(s ?? '').trim();
	if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
		try {
			return JSON.parse(t.startsWith("'") ? `"${t.slice(1, -1).replace(/"/g, '\\"')}"` : t);
		} catch {
			return t.slice(1, -1);
		}
	}
	return t;
};

/**
 * 读取本机 ~/.codex/config.toml 里当前生效的模型与 API 配置（只做够用的轻量解析）。
 * 这样设置界面能直接告诉用户「现在接的是哪个 API」。
 */
export const readCodexConfig = () => {
	const home = os.homedir();
	const file = path.join(home, '.codex', 'config.toml');
	const out = {
		exists: fs.existsSync(file),
		path: file,
		model: '',
		provider: '',
		providerName: '',
		baseUrl: '',
		wireApi: '',
		apiKey: '',
		apiKeyEnv: '',
		reasoningEffort: '',
	};
	if (!out.exists) return out;
	let text = '';
	try {
		text = fs.readFileSync(file, 'utf8');
	} catch {
		return out;
	}
	let section = '';
	const sections = {};
	for (const rawLine of text.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line || line.startsWith('#')) continue;
		const sec = line.match(/^\[([^\]]+)\]$/);
		if (sec) {
			section = sec[1].trim();
			sections[section] = sections[section] ?? {};
			continue;
		}
		const kv = line.match(/^([\w.-]+)\s*=\s*(.+)$/);
		if (!kv) continue;
		const key = kv[1];
		const val = unquote(kv[2]);
		if (!section) {
			if (key === 'model') out.model = val;
			else if (key === 'model_provider') out.provider = val;
			else if (key === 'model_reasoning_effort') out.reasoningEffort = val;
		} else {
			sections[section][key] = val;
		}
	}
	const prov = out.provider ? sections[`model_providers.${out.provider}`] : null;
	if (prov) {
		out.providerName = prov.name ?? '';
		out.baseUrl = prov.base_url ?? '';
		out.wireApi = prov.wire_api ?? '';
		out.apiKey = prov.experimental_bearer_token ?? '';
		out.apiKeyEnv = prov.env_key ?? '';
	}
	return out;
};

/** 当前实际生效的 Agent 配置：本软件设置优先，否则用 ~/.codex */
export const resolveAgentConfig = (settings, codexCfg = readCodexConfig()) => {
	const a = settings.agent ?? {};
	if (a.mode === 'custom' && a.baseUrl) {
		return {
			mode: 'custom',
			source: 'app',
			provider: a.provider || 'custom',
			baseUrl: a.baseUrl,
			apiKey: a.apiKey || '',
			model: a.model || '',
			wireApi: a.wireApi || 'responses',
			reasoningEffort: a.reasoningEffort || '',
			codexBin: a.codexBin || '',
		};
	}
	return {
		mode: 'inherit',
		source: 'codex',
		provider: codexCfg.provider || 'openai',
		providerName: codexCfg.providerName || '',
		baseUrl: codexCfg.baseUrl || 'https://api.openai.com/v1',
		apiKey: codexCfg.apiKey || (codexCfg.apiKeyEnv ? process.env[codexCfg.apiKeyEnv] || '' : ''),
		model: codexCfg.model || '',
		wireApi: codexCfg.wireApi || 'responses',
		reasoningEffort: codexCfg.reasoningEffort || '',
		codexBin: a.codexBin || '',
	};
};

/** 测试 Agent API 连通性：请求 OpenAI 兼容的 /models 接口 */
export const testAgentConnection = async ({baseUrl, apiKey}) => {
	const base = String(baseUrl ?? '').trim().replace(/\/$/, '');
	if (!base) return {ok: false, message: '请先填写 Base URL'};
	if (!/^https?:\/\//i.test(base)) return {ok: false, message: 'Base URL 需要以 http:// 或 https:// 开头'};
	const headers = {};
	if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
	try {
		const r = await fetch(`${base}/models`, {headers, signal: AbortSignal.timeout(15000)});
		const text = await r.text();
		let json = null;
		try {
			json = JSON.parse(text);
		} catch {
			/* ignore */
		}
		if (!r.ok) {
			const detail = json?.error?.message ?? json?.message ?? text.slice(0, 120);
			return {ok: false, status: r.status, message: `HTTP ${r.status}${detail ? '：' + detail : ''}`};
		}
		const models = Array.isArray(json?.data) ? json.data.map((m) => m?.id).filter(Boolean) : [];
		return {
			ok: true,
			status: r.status,
			models: models.slice(0, 12),
			message: models.length ? `连接成功，可用模型 ${models.length} 个` : '连接成功',
		};
	} catch (e) {
		return {ok: false, message: '连接失败：' + (e?.message ?? e)};
	}
};

/** 给界面用的设置视图（API Key 只给打码后的值） */
export const settingsView = (dataDir) => {
	const settings = loadSettings(dataDir);
	const codex = readCodexConfig();
	const effective = resolveAgentConfig(settings, codex);
	return {
		agent: {
			mode: settings.agent.mode,
			provider: settings.agent.provider,
			baseUrl: settings.agent.baseUrl,
			model: settings.agent.model,
			wireApi: settings.agent.wireApi,
			reasoningEffort: settings.agent.reasoningEffort,
			codexBin: settings.agent.codexBin,
			apiKeyMasked: maskKey(settings.agent.apiKey),
			hasApiKey: !!settings.agent.apiKey,
		},
		effective: {
			mode: effective.mode,
			source: effective.source,
			provider: effective.provider,
			providerName: effective.providerName ?? '',
			baseUrl: effective.baseUrl,
			model: effective.model,
			wireApi: effective.wireApi,
			reasoningEffort: effective.reasoningEffort,
			apiKeyMasked: maskKey(effective.apiKey),
			hasApiKey: !!effective.apiKey,
		},
		codex: {
			exists: codex.exists,
			path: codex.path,
			model: codex.model,
			provider: codex.provider,
			baseUrl: codex.baseUrl,
			wireApi: codex.wireApi,
			apiKeyMasked: maskKey(codex.apiKey),
			hasApiKey: !!codex.apiKey,
		},
		voice: {
			url: settings.voice.url,
			apiKeyMasked: maskKey(settings.voice.apiKey),
			hasApiKey: !!settings.voice.apiKey,
			autoStart: !!settings.voice.autoStart,
			runtimePath: settings.voice.runtimePath,
			exePath: settings.voice.exePath,
			hfEndpoint: settings.voice.hfEndpoint ?? 'https://hf-mirror.com',
			cloud: {
				mode: settings.voice.cloud?.mode ?? 'auto',
				baseUrl: settings.voice.cloud?.baseUrl ?? '',
				apiKeyMasked: maskKey(settings.voice.cloud?.apiKey),
				hasApiKey: !!settings.voice.cloud?.apiKey,
				model: settings.voice.cloud?.model ?? '',
				voice: settings.voice.cloud?.voice ?? '',
			},
		},
		dataDir,
		settingsFile: settingsFile(dataDir),
	};
};
