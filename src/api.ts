// 前端 API 客户端：自动发现后端地址（Electron 桥或本地开发）
let cachedBase: string | null = null;

export const getServerBase = async (): Promise<string> => {
	if (cachedBase) return cachedBase;
	// Electron 环境：通过 preload 桥拿端口
	const w = window as any;
	if (w.mandong?.getServerInfo) {
		try {
			const info = await w.mandong.getServerInfo();
			if (info?.port) {
				cachedBase = `http://127.0.0.1:${info.port}`;
				return cachedBase;
			}
		} catch {
			/* fall through */
		}
	}
	// 开发环境：默认 5173 同源代理，或后端固定端口
	cachedBase = 'http://127.0.0.1:6240';
	return cachedBase;
};

export const api = {
	async get(path: string) {
		const base = await getServerBase();
		const r = await fetch(base + path);
		if (!r.ok) throw new Error(`GET ${path} -> ${r.status}`);
		return r.json();
	},
	async post(path: string, body?: any) {
		const base = await getServerBase();
		const r = await fetch(base + path, {
			method: 'POST',
			headers: {'Content-Type': 'application/json'},
			body: body ? JSON.stringify(body) : undefined,
		});
		if (!r.ok) {
			const err = await r.json().catch(() => ({}));
			throw new Error(err.error || `POST ${path} -> ${r.status}`);
		}
		return r.json();
	},
	async put(path: string, body?: any) {
		const base = await getServerBase();
		const r = await fetch(base + path, {
			method: 'PUT',
			headers: {'Content-Type': 'application/json'},
			body: body ? JSON.stringify(body) : undefined,
		});
		if (!r.ok) {
			const err = await r.json().catch(() => ({}));
			throw new Error(err.error || `PUT ${path} -> ${r.status}`);
		}
		return r.json();
	},
	async del(path: string) {
		const base = await getServerBase();
		const r = await fetch(base + path, {method: 'DELETE'});
		if (!r.ok) throw new Error(`DELETE ${path} -> ${r.status}`);
		return r.json();
	},
	/** 上传文件（multipart） */
	async upload(projectId: string, files: File[], category = 'auto') {
		const base = await getServerBase();
		const fd = new FormData();
		fd.append('category', category);
		for (const f of files) fd.append('files', f);
		const r = await fetch(`${base}/api/projects/${projectId}/assets`, {
			method: 'POST',
			body: fd,
		});
		if (!r.ok) {
			const err = await r.json().catch(() => ({}));
			throw new Error(err.error || `上传失败 ${r.status}`);
		}
		return r.json();
	},
	/** 资源文件 URL（素材预览） */
	async fileUrl(projectId: string, relPath: string) {
		const base = await getServerBase();
		return `${base}/api/projects/${projectId}/file/${relPath}`;
	},
	/** 配音引擎状态 */
	async voiceStatus() {
		const base = await getServerBase();
		const r = await fetch(`${base}/api/voice/status`);
		if (!r.ok) throw new Error(`voice status ${r.status}`);
		return r.json();
	},
	/** 启动（或等待）内置配音引擎 */
	async startVoice() {
		const base = await getServerBase();
		const r = await fetch(`${base}/api/voice/start`, {method: 'POST'});
		if (!r.ok) throw new Error(`voice start ${r.status}`);
		return r.json();
	},
	/** 上传原音频，克隆音色（复刻音色） */
	async cloneVoice(input: {name: string; file: File; refText?: string}) {
		const base = await getServerBase();
		const fd = new FormData();
		fd.append('name', input.name);
		fd.append('refText', input.refText ?? '');
		fd.append('audio', input.file);
		const r = await fetch(`${base}/api/voice/clone`, {method: 'POST', body: fd});
		const j = await r.json().catch(() => ({}));
		if (!r.ok) throw new Error(j.error || `克隆失败 ${r.status}`);
		return j;
	},
	/** 环境健康检查 */
	async health() {
		const base = await getServerBase();
		const r = await fetch(`${base}/api/health`);
		if (!r.ok) throw new Error(`health ${r.status}`);
		return r.json();
	},
};

export interface HealthInfo {
	ok: boolean;
	version?: string;
	dataDir?: string;
	voiceStudio?: {ok: boolean; url?: string; error?: string; exe?: string | null; version?: string; device?: string};
	agent?: {available: boolean; bin?: string; source?: string; baseUrl?: string; model?: string};
}

// —— 类型 ——
export interface Project {
	id: string;
	name: string;
	createdAt: number;
	imageCount: number;
	hasVideo: boolean;
}

export interface Asset {
	path: string;
	width?: number;
	height?: number;
	aspect?: number;
	hasAlpha?: boolean;
	format?: string;
	coverage?: number;
	avgColor?: string;
	brightness?: number;
	suggestedRole?: 'char' | 'bg' | 'prop';
	alphaBox?: {left: number; top: number; right: number; bottom: number};
	touchesBottom?: boolean;
	durationSec?: number;
	bytes: number;
}

export interface VoiceProfile {
	id: string;
	name: string;
	language?: string;
	kind?: string;
	refText?: string;
	audioUrl?: string;
}

export interface VoiceLine {
	id: string;
	character?: string;
	text: string;
	voice?: string;
	speed?: number;
	gap?: number;
	startAt?: number;
}

export interface VoiceConfig {
	fps: number;
	width: number;
	height: number;
	leadIn: number;
	gap: number;
	tail: number;
	characters?: Record<string, {voice?: string; speed?: number; color?: string}>;
	lines: VoiceLine[];
}

export interface ChatMessage {
	role: 'user' | 'assistant' | 'system' | 'tool' | 'error';
	content: string;
}
