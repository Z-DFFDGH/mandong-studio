// VoiceStudio 本地语音服务客户端（OpenAI 兼容接口）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const baseUrl = () =>
	(process.env.VOICESTUDIO_URL || 'http://127.0.0.1:3900').replace(/\/$/, '');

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

export const synth = async ({text, voice = 'default', speed = 1, instruct, language, seed}) => {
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
	});
	if (!res.ok) {
		const msg = await res.text().catch(() => '');
		throw new Error(`配音失败 HTTP ${res.status}: ${msg.slice(0, 300)}`);
	}
	const buf = Buffer.from(await res.arrayBuffer());
	return {buffer: buf, durationSec: wavDuration(buf)};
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
