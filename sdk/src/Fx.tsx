import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import type {Children, Ease} from './types';
import {useShot, useStage} from './Stage';
import {clamp, ease, noise, rand} from './easing';

export type FxType =
	| 'flash'
	| 'fade'
	| 'vignette'
	| 'letterbox'
	| 'speedlines'
	| 'particles'
	| 'tint'
	| 'spotlight';

export interface FxProps {
	/** 特效类型 */
	type: FxType;
	/** 生效起始帧（全片绝对帧，默认当前镜头起点） */
	from?: number;
	/** 生效结束帧（全片绝对帧，默认当前镜头结束） */
	to?: number;
	/** flash：闪白峰值所在帧（全片绝对帧） */
	at?: number;
	/** flash / fade 持续帧数 */
	duration?: number;
	/** 颜色 */
	color?: string;
	/** 强度 0~1 */
	strength?: number;
	/** 不透明度 0~1 */
	opacity?: number;
	/** fade 方向：in = 从色块淡入画面；out = 画面淡出到色块 */
	direction?: 'in' | 'out';
	/** particles 粒子种类 */
	kind?: 'snow' | 'petals' | 'dust' | 'sparkle' | 'embers';
	/** particles 粒子数量 */
	count?: number;
	/** particles 速度倍率 */
	speed?: number;
	/** particles / speedlines 随机种子 */
	seed?: string;
	/** letterbox 目标宽高比（如 2.35） */
	ratio?: number;
	/** spotlight 中心与半径（归一化） */
	x?: number;
	y?: number;
	radius?: number;
	/** tint 混合模式 */
	blend?: 'normal' | 'soft-light' | 'overlay' | 'multiply' | 'screen';
	/** 层级 */
	z?: number;
}

/**
 * 叠加特效（不需要包内容）：
 *
 *   <Fx type="flash" at={tl.startOf('l3')} duration={10} />        闪白
 *   <Fx type="vignette" strength={0.6} />                          暗角
 *   <Fx type="speedlines" from={f} to={f+12} />                    集中线
 *   <Fx type="particles" kind="petals" count={40} />               飘落粒子
 *   <Fx type="tint" color="#ff9ec4" opacity={0.18} blend="soft-light" />  色调
 *   <Fx type="letterbox" ratio={2.35} />                           电影黑边
 *   <Fx type="spotlight" x={0.3} y={0.45} radius={0.3} />          聚光
 *   <Fx type="fade" direction="in" duration={12} color="#000" />   淡入淡出
 */
export const Fx: React.FC<FxProps> = ({
	type,
	from,
	to,
	at,
	duration = 10,
	color = '#ffffff',
	strength = 0.8,
	opacity = 1,
	direction = 'in',
	kind = 'snow',
	count = 36,
	speed = 1,
	seed = 'fx',
	ratio = 2.35,
	x = 0.5,
	y = 0.5,
	radius = 0.3,
	blend = 'normal',
	z = 40,
}) => {
	const frame = useCurrentFrame();
	const shot = useShot();
	const {width: W, height: H} = useStage();
	const start = from ?? shot.from;
	const end = to ?? shot.from + shot.duration;
	const local = frame - shot.from;

	if (frame < start || frame >= end) {
		return null;
	}

	const base: React.CSSProperties = {
		position: 'absolute',
		inset: 0,
		pointerEvents: 'none',
		zIndex: z,
	};

	if (type === 'flash') {
		const peak = at ?? start;
		const dt = frame - peak;
		if (dt < 0 || dt >= duration) {
			return null;
		}
		const o = strength * Math.pow(1 - dt / duration, 1.6) * opacity;
		return <AbsoluteFill style={{...base, backgroundColor: color, opacity: o}} />;
	}

	if (type === 'fade') {
		const d = Math.max(1, duration);
		const p = clamp((frame - start) / d);
		const o = (direction === 'in' ? 1 - p : p) * opacity;
		return <AbsoluteFill style={{...base, backgroundColor: color, opacity: o}} />;
	}

	if (type === 'vignette') {
		return (
			<AbsoluteFill
				style={{
					...base,
					background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,${(
						strength * opacity
					).toFixed(3)}) 100%)`,
				}}
			/>
		);
	}

	if (type === 'letterbox') {
		const bar = Math.max(0, (H - W / ratio) / 2);
		return (
			<AbsoluteFill style={base}>
				<div
					style={{
						position: 'absolute',
						left: 0,
						right: 0,
						top: 0,
						height: bar,
						backgroundColor: '#000',
					}}
				/>
				<div
					style={{
						position: 'absolute',
						left: 0,
						right: 0,
						bottom: 0,
						height: bar,
						backgroundColor: '#000',
					}}
				/>
			</AbsoluteFill>
		);
	}

	if (type === 'tint') {
		return (
			<AbsoluteFill
				style={{
					...base,
					backgroundColor: color,
					opacity,
					mixBlendMode: blend,
				}}
			/>
		);
	}

	if (type === 'spotlight') {
		return (
			<AbsoluteFill
				style={{
					...base,
					background: `radial-gradient(circle at ${(x * 100).toFixed(1)}% ${(y * 100).toFixed(1)}%, rgba(0,0,0,0) ${(radius * 100).toFixed(1)}%, rgba(0,0,0,${(strength * opacity).toFixed(3)}) ${(radius * 190).toFixed(1)}%)`,
				}}
			/>
		);
	}

	if (type === 'speedlines') {
		const n = Math.round(40 + strength * 60);
		const tick = Math.floor(frame / 2);
		const lines: React.ReactNode[] = [];
		const cx = x * W;
		const cy = y * H;
		const outer = Math.hypot(W, H);
		for (let i = 0; i < n; i++) {
			const ang = (i / n) * Math.PI * 2 + rand(`${seed}-a-${i}-${tick}`) * 0.12;
			const inner = (0.28 + rand(`${seed}-r-${i}-${tick}`) * 0.2) * Math.min(W, H);
			const wdt = 2 + rand(`${seed}-w-${i}-${tick}`) * 9;
			const x1 = cx + Math.cos(ang) * inner;
			const y1 = cy + Math.sin(ang) * inner;
			const x2 = cx + Math.cos(ang) * outer;
			const y2 = cy + Math.sin(ang) * outer;
			lines.push(
				<polygon
					key={i}
					points={`${x1.toFixed(1)},${y1.toFixed(1)} ${(x2 + Math.sin(ang) * wdt).toFixed(1)},${(y2 - Math.cos(ang) * wdt).toFixed(1)} ${(x2 - Math.sin(ang) * wdt).toFixed(1)},${(y2 + Math.cos(ang) * wdt).toFixed(1)}`}
					fill={color}
					opacity={(0.5 + rand(`${seed}-o-${i}`) * 0.5) * opacity}
				/>,
			);
		}
		return (
			<AbsoluteFill style={base}>
				<svg width={W} height={H} style={{position: 'absolute', inset: 0}}>
					{lines}
				</svg>
			</AbsoluteFill>
		);
	}

	// particles
	const items: React.ReactNode[] = [];
	for (let i = 0; i < count; i++) {
		const rx = rand(`${seed}-x-${i}`);
		const ry = rand(`${seed}-y-${i}`);
		const rs = rand(`${seed}-s-${i}`);
		const rp = rand(`${seed}-p-${i}`);
		const size = (0.006 + rs * 0.014) * H;
		let px = rx;
		let py = ry;
		let rot = 0;
		let o = 1;
		let bg = color;
		let radius2: string | number = '50%';
		let blur = 0;

		if (kind === 'snow') {
			py = (ry + (local * speed * (0.0022 + rs * 0.002))) % 1;
			px = (rx + Math.sin(local * 0.03 + rp * 6.28) * 0.02) % 1;
			bg = '#ffffff';
			o = 0.55 + rs * 0.45;
			blur = rs * 2;
		} else if (kind === 'petals') {
			py = (ry + (local * speed * (0.0026 + rs * 0.002))) % 1;
			px = (rx + Math.sin(local * 0.04 + rp * 6.28) * 0.05) % 1;
			rot = local * (2 + rs * 4) + rp * 360;
			bg = color === '#ffffff' ? '#ffc4d6' : color;
			radius2 = '60% 40% 60% 40%';
			o = 0.75 + rs * 0.25;
		} else if (kind === 'dust') {
			px = (rx + Math.sin(local * 0.01 + rp * 6.28) * 0.03) % 1;
			py = (ry + Math.cos(local * 0.008 + rp * 6.28) * 0.02) % 1;
			bg = '#ffffff';
			o = (0.12 + rs * 0.3) * (0.6 + 0.4 * Math.sin(local * 0.05 + rp * 6.28));
			blur = 2 + rs * 4;
		} else if (kind === 'sparkle') {
			const tw = 0.5 + 0.5 * Math.sin(local * (0.12 + rs * 0.2) + rp * 6.28);
			o = tw * opacity;
			bg = color === '#ffffff' ? '#fff7c2' : color;
			radius2 = '2px';
			rot = 45;
		} else {
			// embers
			py = (ry - (local * speed * (0.003 + rs * 0.003)) + 10) % 1;
			px = (rx + Math.sin(local * 0.05 + rp * 6.28) * 0.02) % 1;
			bg = color === '#ffffff' ? '#ffb347' : color;
			o = (0.4 + rs * 0.6) * (0.6 + 0.4 * Math.sin(local * 0.2 + rp * 6.28));
			blur = 1;
		}

		items.push(
			<div
				key={i}
				style={{
					position: 'absolute',
					left: `${(px * W).toFixed(2)}px`,
					top: `${(py * H).toFixed(2)}px`,
					width: size,
					height: kind === 'petals' ? size * 0.62 : size,
					background: bg,
					borderRadius: radius2,
					opacity: o * opacity,
					transform: `rotate(${rot.toFixed(1)}deg)`,
					filter: blur ? `blur(${blur.toFixed(1)}px)` : undefined,
					boxShadow:
						kind === 'embers' || kind === 'sparkle'
							? `0 0 ${size}px ${bg}`
							: undefined,
				}}
			/>,
		);
	}
	return <AbsoluteFill style={base}>{items}</AbsoluteFill>;
};

export interface MotionProps {
	/** 模糊从 a 到 b（px） */
	blur?: [number, number];
	/** 缩放从 a 到 b */
	scale?: [number, number];
	/** 不透明度从 a 到 b */
	opacity?: [number, number];
	/** 水平位移从 a 到 b（占画面宽度比例） */
	x?: [number, number];
	/** 垂直位移从 a 到 b（占画面高度比例） */
	y?: [number, number];
	/** 动画时长（帧，默认当前镜头全长） */
	duration?: number;
	/** 动画起始帧（镜头内局部帧，默认 0） */
	startFrame?: number;
	/** 缓动 */
	ease?: Ease;
	/** 震动：镜头内局部帧 + 强度 */
	shake?: {at: number; power?: number; frames?: number}[];
	/** 冲击放大：镜头内局部帧 + 强度 */
	punch?: {at: number; power?: number; frames?: number}[];
	children?: Children;
}

/**
 * 包裹式动效：给一组内容加模糊过渡、缩放、位移、震动、冲击。
 *
 *   <Motion blur={[14, 0]} duration={18}> ... </Motion>          开场由虚到实
 *   <Motion shake={[{at: 30, power: 1}]}> ... </Motion>           台词冲击时抖一下
 */
export const Motion: React.FC<MotionProps> = ({
	blur,
	scale,
	opacity,
	x,
	y,
	duration,
	startFrame = 0,
	ease: easeName = 'outCubic',
	shake = [],
	punch = [],
	children,
}) => {
	const frame = useCurrentFrame();
	const shot = useShot();
	const {width: W, height: H} = useStage();
	const local = shot.local;
	const d = duration ?? shot.duration;
	const p = ease(easeName)(clamp((local - startFrame) / Math.max(1, d)));
	const mix = (pair?: [number, number]) =>
		pair ? pair[0] + (pair[1] - pair[0]) * p : undefined;

	let dx = 0;
	let dy = 0;
	let rot = 0;
	for (const s of shake) {
		const f = s.frames ?? 12;
		const dt = local - s.at;
		if (dt >= 0 && dt < f) {
			const decay = Math.pow(1 - dt / f, 2) * (s.power ?? 1);
			dx += noise(frame, `ms-x-${s.at}`, 2.4) * decay * 0.02 * W;
			dy += noise(frame, `ms-y-${s.at}`, 2.4) * decay * 0.02 * H;
			rot += noise(frame, `ms-r-${s.at}`, 2) * decay * 1.2;
		}
	}
	let punchScale = 1;
	for (const pu of punch) {
		const f = pu.frames ?? 10;
		const dt = local - pu.at;
		if (dt >= 0 && dt < f) {
			const k = Math.sin((dt / f) * Math.PI);
			punchScale += k * 0.06 * (pu.power ?? 1);
		}
	}

	const b = mix(blur);
	const sc = (mix(scale) ?? 1) * punchScale;
	const op = mix(opacity);
	const ox = (mix(x) ?? 0) * W + dx;
	const oy = (mix(y) ?? 0) * H + dy;

	const transforms = [
		`translate(${ox.toFixed(2)}px, ${oy.toFixed(2)}px)`,
		`scale(${sc.toFixed(4)})`,
		rot ? `rotate(${rot.toFixed(3)}deg)` : '',
	]
		.filter(Boolean)
		.join(' ');

	return (
		<AbsoluteFill
			style={{
				transform: transforms,
				opacity: op,
				filter: b !== undefined ? `blur(${b.toFixed(2)}px)` : undefined,
			}}
		>
			{children}
		</AbsoluteFill>
	);
};
