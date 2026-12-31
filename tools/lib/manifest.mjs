// 由 voice.json + 实际配音时长生成 src/voice-manifest.ts（时间轴的唯一来源）
import fs from 'node:fs';
import path from 'node:path';
import {readJson} from './paths.mjs';

export const DEFAULT_VOICE_CONFIG = {
	fps: 30,
	width: 1920,
	height: 1080,
	/** 第一句之前留白（秒） */
	leadIn: 0.6,
	/** 句与句之间默认停顿（秒） */
	gap: 0.35,
	/** 最后一句之后留白（秒） */
	tail: 1.2,
	lines: [],
};

export const readVoiceConfig = (project) => {
	const file = path.join(project, 'voice.json');
	const cfg = readJson(file, null);
	if (!cfg) {
		return {...DEFAULT_VOICE_CONFIG};
	}
	return {...DEFAULT_VOICE_CONFIG, ...cfg, lines: Array.isArray(cfg.lines) ? cfg.lines : []};
};

const audioDuration = (file) => {
	try {
		const buf = fs.readFileSync(file);
		if (buf.length < 44 || buf.slice(0, 4).toString('ascii') !== 'RIFF') {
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
		return byteRate ? dataLen / byteRate : 0;
	} catch {
		return 0;
	}
};

/**
 * 计算时间轴并写 src/voice-manifest.ts
 * 返回 {manifest, missing}
 */
export const buildManifest = (project, {write = true} = {}) => {
	const cfg = readVoiceConfig(project);
	const fps = cfg.fps || 30;
	const leadIn = cfg.leadIn ?? 0.6;
	const gap = cfg.gap ?? 0.35;
	const tail = cfg.tail ?? 1.2;

	const lines = [];
	const missing = [];
	let cursor = Math.round(leadIn * fps);

	for (const raw of cfg.lines) {
		if (!raw || !raw.id || typeof raw.text !== 'string') {
			continue;
		}
		const relFile = `voice/${raw.id}.wav`;
		const abs = path.join(project, 'public', relFile);
		const dur = fs.existsSync(abs) ? audioDuration(abs) : 0;
		if (dur <= 0) {
			missing.push(raw.id);
		}
		const frames = Math.max(1, Math.ceil(dur * fps));
		const start =
			raw.startAt !== undefined && raw.startAt !== null
				? Math.max(0, Math.round(raw.startAt * fps))
				: cursor + Math.round((raw.gap ?? gap) * fps);
		const end = start + frames;
		cursor = end;
		lines.push({
			id: raw.id,
			text: raw.text,
			character: raw.character,
			voice: raw.voice,
			file: dur > 0 ? relFile : undefined,
			durationSec: Number(dur.toFixed(3)),
			startFrame: start,
			endFrame: end,
			frames,
		});
	}

	const totalFrames = Math.max(90, cursor + Math.round(tail * fps));
	const manifest = {fps, totalFrames, lines};

	if (write) {
		const body = `// 自动生成，请勿手改。改台词请编辑 voice.json 后运行：mj tts
import {createTimeline, type VoiceManifest} from '@mandong/sdk';

export const voiceManifest: VoiceManifest = ${JSON.stringify(manifest, null, 2)};

/** 时间轴：tl.at('l1') 拿到某句的起止帧；tl.total 是全片总帧数 */
export const tl = createTimeline(voiceManifest);
`;
		const out = path.join(project, 'src', 'voice-manifest.ts');
		fs.mkdirSync(path.dirname(out), {recursive: true});
		fs.writeFileSync(out, body, 'utf8');
	}

	return {manifest, missing, config: cfg};
};
