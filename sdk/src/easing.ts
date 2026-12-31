import {Easing} from 'remotion';
import type {Ease, Key} from './types';

const EASE_MAP: Record<string, (t: number) => number> = {
	linear: (t) => t,
	in: Easing.in(Easing.quad),
	out: Easing.out(Easing.quad),
	inOut: Easing.inOut(Easing.quad),
	inQuad: Easing.in(Easing.quad),
	outQuad: Easing.out(Easing.quad),
	inOutQuad: Easing.inOut(Easing.quad),
	inCubic: Easing.in(Easing.cubic),
	outCubic: Easing.out(Easing.cubic),
	inOutCubic: Easing.inOut(Easing.cubic),
	inQuart: Easing.in(Easing.poly(4)),
	outQuart: Easing.out(Easing.poly(4)),
	inOutQuart: Easing.inOut(Easing.poly(4)),
	outQuint: Easing.out(Easing.poly(5)),
	inOutQuint: Easing.inOut(Easing.poly(5)),
	inExpo: Easing.in(Easing.exp),
	outExpo: Easing.out(Easing.exp),
	inOutExpo: Easing.inOut(Easing.exp),
	inOutSine: Easing.inOut(Easing.sin),
	outBack: Easing.out(Easing.back(1.6)),
	inBack: Easing.in(Easing.back(1.6)),
	outElastic: Easing.out(Easing.elastic(1)),
	outBounce: Easing.bounce,
};

/** 把缓动名或函数统一成函数 */
export const ease = (e: Ease = 'linear'): ((t: number) => number) =>
	typeof e === 'function' ? e : (EASE_MAP[e] ?? EASE_MAP.linear);

export const clamp = (v: number, min = 0, max = 1) =>
	Math.min(max, Math.max(min, v));

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 进度：frame 在 [from, to] 内的 0~1 进度（带缓动） */
export const progress = (
	frame: number,
	from: number,
	to: number,
	e: Ease = 'linear',
): number => {
	if (to <= from) {
		return frame >= to ? 1 : 0;
	}
	return ease(e)(clamp((frame - from) / (to - from)));
};

/** 在 [from, to] 帧之间把数值从 a 过渡到 b */
export const tween = (
	frame: number,
	from: number,
	to: number,
	a: number,
	b: number,
	e: Ease = 'linear',
): number => lerp(a, b, progress(frame, from, to, e));

const isNum = (v: unknown): v is number => typeof v === 'number';

/**
 * 关键帧插值。kfs 的 t 为 0~1，value 可为数字或数字数组。
 * 返回当前进度对应的插值结果。
 */
export function interp(frame: number, duration: number, kfs: Key<number>[]): number;
export function interp(
	frame: number,
	duration: number,
	kfs: Key<number[]>[],
): number[];
export function interp(
	frame: number,
	duration: number,
	kfs: Key<number | number[]>[],
): number | number[] {
	if (kfs.length === 0) {
		return 0;
	}
	const sorted = [...kfs].sort((a, b) => a.t - b.t);
	const p = duration <= 0 ? 1 : clamp(frame / duration);
	if (p <= sorted[0].t) {
		return sorted[0].value;
	}
	const last = sorted[sorted.length - 1];
	if (p >= last.t) {
		return last.value;
	}
	for (let i = 1; i < sorted.length; i++) {
		const cur = sorted[i];
		const prev = sorted[i - 1];
		if (p <= cur.t) {
			const local = clamp((p - prev.t) / Math.max(1e-6, cur.t - prev.t));
			const k = ease(cur.ease ?? 'linear')(local);
			const pv = prev.value;
			const cv = cur.value;
			if (Array.isArray(pv) && Array.isArray(cv)) {
				return pv.map((v, idx) => lerp(v, cv[idx] ?? v, k));
			}
			if (isNum(pv) && isNum(cv)) {
				return lerp(pv, cv, k);
			}
			return k < 1 ? pv : cv;
		}
	}
	return last.value;
}

/** 确定性伪随机（0~1），同一 seed 每次渲染结果一致 */
export const rand = (seed: string | number): number => {
	let h = 2166136261;
	const s = String(seed);
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	h = Math.imul(h ^ (h >>> 15), 2246822507);
	h = Math.imul(h ^ (h >>> 13), 3266489909);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** 帧率无关的平滑噪声（-1~1），用于手持晃动、漂浮等 */
export const noise = (frame: number, seed: string | number, speed = 1) => {
	const f = frame * speed;
	const i = Math.floor(f);
	const t = f - i;
	const a = rand(`${seed}:${i}`) * 2 - 1;
	const b = rand(`${seed}:${i + 1}`) * 2 - 1;
	const k = t * t * (3 - 2 * t);
	return a + (b - a) * k;
};
