import type {VoiceLine, VoiceManifest} from './types';

/**
 * 时间轴：由配音清单（src/voice-manifest.ts）创建。
 * 所有帧号都是全片绝对帧。
 */
export interface Timeline {
	fps: number;
	/** 全片总帧数 */
	total: number;
	/** 全部台词行（按开始时间排序） */
	lines: VoiceLine[];
	/** 取某句台词；不存在时抛错并列出可用 id */
	at(id: string): VoiceLine;
	/** 是否存在该台词 */
	has(id: string): boolean;
	/** 某句开始帧 */
	startOf(id: string): number;
	/** 某句结束帧 */
	endOf(id: string): number;
	/** 当前帧正在说的台词（没有则 null） */
	speaking(frame: number): VoiceLine | null;
	/** 当前帧之后最近一条将要开始的台词 */
	next(frame: number): VoiceLine | null;
	/** 覆盖若干句的时间段：{from, durationInFrames, end} */
	span(
		ids: string | string[],
		opts?: {before?: number; after?: number},
	): {from: number; durationInFrames: number; end: number};
	/** 全部台词结束帧 */
	voiceEnd: number;
}

const build = (m: VoiceManifest): Timeline => {
	const lines = [...m.lines].sort((a, b) => a.startFrame - b.startFrame);
	const byId = new Map(lines.map((l) => [l.id, l]));
	const at = (id: string): VoiceLine => {
		const l = byId.get(id);
		if (!l) {
			throw new Error(
				`[timeline] 找不到台词 "${id}"。可用 id: ${lines
					.map((x) => x.id)
					.join(', ') || '(无)'}`,
			);
		}
		return l;
	};
	const voiceEnd = lines.length
		? Math.max(...lines.map((l) => l.endFrame))
		: 0;
	return {
		fps: m.fps,
		total: m.totalFrames,
		lines,
		at,
		has: (id) => byId.has(id),
		startOf: (id) => at(id).startFrame,
		endOf: (id) => at(id).endFrame,
		speaking: (frame) =>
			lines.find((l) => frame >= l.startFrame && frame < l.endFrame) ?? null,
		next: (frame) =>
			lines.find((l) => l.startFrame > frame) ?? null,
		span: (ids, opts) => {
			const raw = Array.isArray(ids) ? ids : [ids];
			if (raw.length === 0) {
				// 没有台词时（片头/空镜），覆盖全片
				return {from: 0, durationInFrames: Math.max(1, m.totalFrames), end: m.totalFrames};
			}
			const list = raw.map(at);
			const first = list[0];
			const last = list[list.length - 1];
			const before = opts?.before ?? 0;
			const after = opts?.after ?? 0;
			const from = Math.max(0, first.startFrame - before);
			const end = last.endFrame + after;
			return {from, durationInFrames: Math.max(1, end - from), end};
		},
		voiceEnd,
	};
};

let CURRENT: Timeline | null = null;

/**
 * 由配音清单创建时间轴（一个工程只需要调用一次）。
 * 生成的 src/voice-manifest.ts 已经调用过它，直接 import tl 即可。
 */
export const createTimeline = (m: VoiceManifest): Timeline => {
	CURRENT = build(m);
	return CURRENT;
};

/** 取当前时间轴（组件内部使用） */
export const useTimeline = (): Timeline => {
	if (!CURRENT) {
		throw new Error(
			'[timeline] 尚未创建时间轴：请在 src/voice-manifest.ts 中调用 createTimeline()',
		);
	}
	return CURRENT;
};
