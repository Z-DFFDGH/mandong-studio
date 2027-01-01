// VoiceStudio 本地语音服务客户端（OpenAI 兼容接口）+ 云端 TTS 备用通道
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const baseUrl = () =>
	(process.env.VOICESTUDIO_URL || 'http://127.0.0.1:3900').replace(/\/$/, '');

// ================= 云端 TTS（OpenAI 兼容 /audio/speech） =================

const cloudConfig = () => ({
	mode: process.env.VOICE_CLOUD_MODE || 'auto',
	url: (process.env.VOICE_CLOUD_URL || '').replace(/\/$/, ''),
	apiKey: process.env.VOICE_CLOUD_API_KEY || '',
	model: process.env.VOICE_CLOUD_MODEL || '',
	voice: process.env.VOICE_CLOUD_VOICE || 'default',
});

export const cloudReady = () => {
	const c = cloudConfig();
	return !!(c.url && c.apiKey);
};

/** 云端 TTS 状态（给界面显示用） */
export const cloudStatus = () => {
	const c = cloudConfig();
	return {
		mode: c.mode,
		configured: !!(c.url && c.apiKey),
		url: c.url,
		model: c.model,
		voice: c.voice,
	};
};

// 本地引擎健康缓存：auto 模式下避免每句台词都探测
let localHealthCache = {ok: false, at: 0};
const LOCAL_HEALTH_TTL = 60 * 1000;
const localHealthy = async () => {
	if (Date.now() - localHealthCache.at < LOCAL_HEALTH_TTL) {
		return localHealthCache.ok;
	}
	const h = await health();
	localHealthCache = {ok: !!h.ok, at: Date.now()};
	return localHealthCache.ok;
};
export const refreshLocalHealth = async () => {
	localHealthCache.at = 0;
	return localHealthy();
};

const cloudHeaders = () => ({
	'Content-Type': 'application/json',
	Authorization: `Bearer ${cloudConfig().apiKey}`,
});

const cloudSynth = async ({text, voice, speed = 1}) => {
	const c = cloudConfig();
	const res = await fetch(c.url + '/audio/speech', {
		method: 'POST',
		headers: cloudHeaders(),
		body: JSON.stringify({
			model: c.model || 'FunAudioLLM/CosyVoice2-0.5B',
			input: text,
			voice: voice && voice !== 'default' ? voice : c.voice,
			response_format: 'wav',
			speed,
		}),
		signal: AbortSignal.timeout(120 * 1000),
	});
	if (!res.ok) {
		const msg = await res.text().catch(() => '');
		throw new Error(`云端配音失败 HTTP ${res.status}: ${msg.slice(0, 300)}`);
	}
	const buf = Buffer.from(await res.arrayBuffer());
	return {buffer: buf, durationSec: wavDuration(buf)};
};

const headers = () => {
	const h = {'Content-Type': 'application/json'};
	const key = process.env.VOICESTUDIO_API_KEY || process.env.OMNIVOICE_API_KEY;
	if (key) {
		h.Authorization = `Bearer ${key}`;
	}
	return h;
};

const getJson = async (p) => {
	const res = await fetch(baseUrl() + p, {headers: headers()});
	if (!res.ok) {
		throw new Error(`${p} -> HTTP ${res.status}`);
	}
	return res.json();
};

export const health = async () => {
	try {
		const h = await getJson('/health');
		return {ok: true, ...h, url: baseUrl()};
	} catch (err) {
		return {ok: false, url: baseUrl(), error: String(err?.message ?? err)};
	}
};

export const listProfiles = async () => {
	try {
		const list = await getJson('/profiles');
		return (Array.isArray(list) ? list : []).map((p) => ({
			id: p.id,
			name: p.name,
			language: p.language,
			kind: p.kind,
			refText: p.ref_text,
			audioUrl: p.audio_url ? baseUrl() + p.audio_url : undefined,
		}));
	} catch {
		return [];
	}
};

export const listEngines = async () => {
	try {
		const e = await getJson('/engines/tts');
		return {
			active: e.active,
			activeModel: e.active_model,
			backends: (e.backends ?? []).map((b) => ({
				id: b.id,
				name: b.display_name,
				available: b.available,
				cloning: b.supports_cloning,
			})),
		};
	} catch {
		return {active: null, backends: []};
	}
};

/** 解析 WAV 头，返回秒数 */
export const wavDuration = (buf) => {
	if (buf.length < 44) {
		return 0;
	}
	if (buf.slice(0, 4).toString('ascii') !== 'RIFF') {
		return 0;
	}
	let offset = 12;
	let byteRate = 0;
	let dataLen = 0;
	while (offset + 8 <= buf.length) {
		const id = buf.slice(offset, offset + 4).toString('ascii');
		const size = buf.readUInt32LE(offset + 4);
		if (id === 'fmt ') {
			byteRate = buf.readUInt32LE(offset + 16);
		} else if (id === 'data') {
			dataLen = size;
			break;
		}
		offset += 8 + size + (size % 2);
	}
	if (!byteRate) {
		return 0;
	}
	return Number((dataLen / byteRate).toFixed(3));
};

const localSynth = async ({text, voice = 'default', speed = 1, instruct, language, seed}) => {
	const body = {
		input: text,
		voice,
		response_format: 'wav',
		speed,
	};
	if (instruct) body.instruct = instruct;
	if (language) body.language = language;
	if (seed !== undefined && seed !== null) body.seed = seed;
	const res = await fetch(baseUrl() + '/v1/audio/speech', {
		method: 'POST',
		headers: headers(),
		body: JSON.stringify(body),
		// CPU 首次推理可能数分钟；10 分钟上限防止极端情况下无限挂起
		signal: AbortSignal.timeout(10 * 60 * 1000),
	});
	if (!res.ok) {
		const msg = await res.text().catch(() => '');
		throw new Error(`配音失败 HTTP ${res.status}: ${msg.slice(0, 300)}`);
	}
	const buf = Buffer.from(await res.arrayBuffer());
	return {buffer: buf, durationSec: wavDuration(buf)};
};

export const synth = async ({text, voice = 'default', speed = 1, instruct, language, seed}) => {
	const cloud = cloudConfig();
	const wantCloud = cloud.mode === 'cloud' || (cloud.mode !== 'local' && cloudReady() && !(await localHealthy()));
	if (wantCloud) {
		return cloudSynth({text, voice, speed});
	}
	try {
		return await localSynth({text, voice, speed, instruct, language, seed});
	} catch (err) {
		// 本地引擎中途失败且配置了云端：自动降级到云端重试
		if (cloud.mode !== 'local' && cloudReady()) {
			return cloudSynth({text, voice, speed});
		}
		throw err;
	}
};

export const lineHash = (line) =>
	crypto
		.createHash('sha1')
		.update(
			JSON.stringify({
				text: line.text,
				voice: line.voice ?? 'default',
				speed: line.speed ?? 1,
				instruct: line.instruct ?? '',
				language: line.language ?? '',
			}),
		)
		.digest('hex')
		.slice(0, 16);

/**
 * 为一句台词生成配音（带缓存）。返回 {file, durationSec, cached}
 */
export const synthLine = async (project, line, {force = false} = {}) => {
	const voiceDir = path.join(project, 'public', 'voice');
	fs.mkdirSync(voiceDir, {recursive: true});
	const file = path.join(voiceDir, `${line.id}.wav`);
	const metaFile = path.join(voiceDir, `${line.id}.json`);
	const hash = lineHash(line);
	if (!force && fs.existsSync(file) && fs.existsSync(metaFile)) {
		try {
			const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
			if (meta.hash === hash) {
				return {file, durationSec: meta.durationSec, cached: true};
			}
		} catch {
			/* 重新生成 */
		}
	}
	const {buffer, durationSec} = await synth(line);
	fs.writeFileSync(file, buffer);
	fs.writeFileSync(
		metaFile,
		JSON.stringify({hash, durationSec, text: line.text, voice: line.voice ?? 'default'}, null, 2),
	);
	return {file, durationSec, cached: false};
};
