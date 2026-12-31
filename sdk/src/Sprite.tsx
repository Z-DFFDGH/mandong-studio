import React from 'react';
import {Img, useCurrentFrame} from 'remotion';
import type {
	Ease,
	EnterPreset,
	ExitPreset,
	IdlePreset,
	Style,
	Vec,
	WalkSpec,
} from './types';
import {asset, useShot, useStage} from './Stage';
import {useTimeline} from './timeline';
import {clamp, ease, noise, progress, rand} from './easing';

export interface SpriteProps {
	/** 立绘图片路径（public 下相对路径，如 char/aya.png，建议透明底 PNG） */
	src: string;
	/**
	 * 按台词切换表情/差分：{default: 'char/a_normal.png', l2: 'char/a_smile.png'}
	 * 说到 l2 时显示 l2 对应的图，其余时间显示 default（缺省用 src）。
	 */
	expression?: Record<string, string>;
	/** 按镜头内帧号切换图片：{30: 'char/a_smile.png'}，取不晚于当前帧的最近一项 */
	swap?: Record<number, string>;
	/** 锚点水平位置 0~1（默认 0.5 居中） */
	x?: number;
	/** 锚点垂直位置 0~1（默认 1 = 脚踩画面底边） */
	y?: number;
	/** 立绘高度占画面高度的比例（默认 0.8） */
	h?: number;
	/** 立绘宽度占画面宽度的比例（一般不用，给了 h 就够） */
	w?: number;
	/** 锚点：bottom = 脚底（默认），center = 中心，top = 头顶 */
	anchor?: 'bottom' | 'center' | 'top';
	/** 水平翻转（面朝左/右） */
	flip?: boolean;
	opacity?: number;
	/** 额外旋转（度） */
	rotate?: number;
	/** 额外缩放 */
	scale?: number;
	/** 入场方式（相对镜头起点） */
	enter?: EnterPreset;
	/** 入场时长（帧，默认 14） */
	enterFrames?: number;
	/** 入场延迟（帧，默认 0） */
	enterDelay?: number;
	/** 退场方式（在镜头最后若干帧执行） */
	exit?: ExitPreset;
	/** 退场时长（帧，默认 10） */
	exitFrames?: number;
	/** 待机动作：breath 呼吸 / sway 轻摆 / float 漂浮 / none */
	idle?: IdlePreset;
	/** 说话时轻微跳动：填台词 id（可多个） */
	talk?: string | string[];
	/** 说话跳动幅度（占画面高度比例，默认 0.008） */
	talkAmp?: number;
	/** 走路：从 from 走到 to，带上下颠簸与左右摇摆 */
	walk?: WalkSpec;
	/** 脚下阴影 */
	shadow?: boolean | {opacity?: number; scale?: number};
	/** 白色描边（让立绘从背景里跳出来） */
	outline?: boolean | {color?: string; width?: number};
	/** 外发光颜色，如 '#8fd8ff' */
	glow?: string;
	/** 颤抖幅度 0~1（愤怒、害怕） */
	tremble?: number;
	/** 层级，大的在上 */
	z?: number;
	style?: Style;
}

const anchorTranslate = (a: 'bottom' | 'center' | 'top') =>
	a === 'bottom' ? '-100%' : a === 'top' ? '0%' : '-50%';

/**
 * 立绘：一张可动的人物/物体图层。
 *
 *   <Sprite src="char/aya.png" x={0.32} y={1} h={0.86}
 *           enter="walk-left" talk="l1"
 *           expression={{default: 'char/aya_normal.png', l3: 'char/aya_smile.png'}} />
 *
 * 位置约定：x/y 是「锚点」的位置，立绘默认以脚底中心为锚点，
 * 所以 y=1 表示脚踩在画面底边，y=0.95 就是稍微离地。
 */
export const Sprite: React.FC<SpriteProps> = ({
	src,
	expression,
	swap,
	x = 0.5,
	y = 1,
	h = 0.8,
	w,
	anchor = 'bottom',
	flip = false,
	opacity = 1,
	rotate = 0,
	scale = 1,
	enter = 'none',
	enterFrames = 14,
	enterDelay = 0,
	exit = 'none',
	exitFrames = 10,
	idle = 'breath',
	talk,
	talkAmp = 0.008,
	walk,
	shadow = false,
	outline = false,
	glow,
	tremble = 0,
	z = 1,
	style,
}) => {
	const frame = useCurrentFrame();
	const shot = useShot();
	const tl = useTimeline();
	const {width: W, height: H} = useStage();
	const local = shot.local;
	const dur = Math.max(1, shot.duration);

	// ---- 当前显示哪张图 ----
	let currentSrc = src;
	const speakingLine = tl.speaking(frame);
	if (expression) {
		const key = speakingLine?.id;
		currentSrc =
			(key && expression[key]) || expression.default || src;
	}
	if (swap) {
		const keys = Object.keys(swap)
			.map(Number)
			.filter((k) => k <= local)
			.sort((a, b) => b - a);
		if (keys.length > 0) {
			currentSrc = swap[keys[0]];
		}
	}

	// ---- 位置（含走路） ----
	let px = x;
	let py = y;
	let bobY = 0;
	let tilt = 0;
	let walkScale = 1;

	if (walk) {
		const s = walk.startFrame ?? 0;
		const e = walk.endFrame ?? dur;
		const p = progress(local, s, e, walk.ease ?? 'inOutSine');
		px = walk.from[0] + (walk.to[0] - walk.from[0]) * p;
		py = walk.from[1] + (walk.to[1] - walk.from[1]) * p;
		const dist = Math.hypot(
			(walk.to[0] - walk.from[0]) * W,
			(walk.to[1] - walk.from[1]) * H,
		);
		const steps = walk.steps ?? Math.max(2, Math.round(dist / (H * 0.16)));
		const phase = p * steps;
		const moving = local >= s && local <= e ? 1 : 0;
		const amp = walk.bob ?? 0.012;
		bobY += -Math.abs(Math.sin(phase * Math.PI)) * amp * H * moving;
		tilt += Math.sin(phase * Math.PI) * (walk.tilt ?? 2) * moving;
		walkScale = 1 + Math.abs(Math.sin(phase * Math.PI)) * 0.012 * moving;
	}

	// ---- 入场 ----
	let enterOpacity = 1;
	let enterX = 0;
	let enterY = 0;
	let enterScale = 1;
	let enterRot = 0;
	if (enter !== 'none') {
		const p = progress(local, enterDelay, enterDelay + enterFrames, 'linear');
		const e = ease('outCubic')(p);
		switch (enter) {
			case 'fade':
				enterOpacity = e;
				break;
			case 'pop':
				enterOpacity = clamp(p * 2.2);
				enterScale = 0.55 + 0.45 * ease('outBack')(p);
				break;
			case 'zoom':
				enterOpacity = clamp(p * 1.8);
				enterScale = 1.35 - 0.35 * e;
				break;
			case 'slide-left':
				enterOpacity = clamp(p * 2);
				enterX = -(1 - e) * W * 0.32;
				break;
			case 'slide-right':
				enterOpacity = clamp(p * 2);
				enterX = (1 - e) * W * 0.32;
				break;
			case 'slide-up':
				enterOpacity = clamp(p * 2);
				enterY = (1 - e) * H * 0.25;
				break;
			case 'slide-down':
				enterOpacity = clamp(p * 2);
				enterY = -(1 - e) * H * 0.25;
				break;
			case 'drop':
				enterOpacity = clamp(p * 3);
				enterY = -(1 - ease('outBounce')(p)) * H * 0.45;
				break;
			case 'walk-left':
			case 'walk-right': {
				const dir = enter === 'walk-left' ? -1 : 1;
				const startX = dir * W * 0.55;
				const e2 = ease('outQuad')(p);
				enterX = (1 - e2) * startX;
				const steps = Math.max(3, Math.round((W * 0.55) / (H * 0.16)));
				const phase = p * steps;
				bobY += -Math.abs(Math.sin(phase * Math.PI)) * 0.012 * H * (1 - p * 0.2);
				tilt += Math.sin(phase * Math.PI) * 2.2 * (1 - p);
				enterOpacity = clamp(p * 4);
				break;
			}
			default:
				break;
		}
	}

	// ---- 退场 ----
	let exitOpacity = 1;
	let exitX = 0;
	let exitScale = 1;
	if (exit !== 'none') {
		const start = dur - exitFrames;
		const p = progress(local, start, dur, 'inCubic');
		switch (exit) {
			case 'fade':
				exitOpacity = 1 - p;
				break;
			case 'slide-left':
				exitOpacity = 1 - p * 0.6;
				exitX = -p * W * 0.35;
				break;
			case 'slide-right':
				exitOpacity = 1 - p * 0.6;
				exitX = p * W * 0.35;
				break;
			case 'zoom':
				exitOpacity = 1 - p;
				exitScale = 1 + p * 0.25;
				break;
			default:
				break;
		}
	}

	// ---- 待机 ----
	let idleRot = 0;
	let idleY = 0;
	let idleScaleY = 1;
	if (idle === 'breath') {
		idleScaleY = 1 + Math.sin(frame / 21) * 0.006;
		idleY = Math.sin(frame / 21) * 0.0015 * H;
	} else if (idle === 'sway') {
		idleRot = Math.sin(frame / 28) * 0.7;
	} else if (idle === 'float') {
		idleY = Math.sin(frame / 17) * 0.008 * H;
		idleRot = Math.sin(frame / 31) * 0.5;
	}

	// ---- 说话跳动 ----
	let talkY = 0;
	let talkScale = 1;
	if (talk) {
		const ids = Array.isArray(talk) ? talk : [talk];
		const active =
			speakingLine && ids.includes(speakingLine.id)
				? speakingLine
				: undefined;
		if (active) {
			const dt = frame - active.startFrame;
			const env = clamp(dt / 4) * clamp((active.endFrame - frame) / 5);
			const beat = Math.abs(Math.sin(dt * 0.62));
			const jitter = 0.55 + 0.45 * rand(`${active.id}:${Math.floor(dt / 3)}`);
			talkY = -beat * jitter * talkAmp * H * env;
			talkScale = 1 + beat * 0.004 * env;
		}
	}

	// ---- 颤抖 ----
	const trembleX = tremble
		? noise(frame, `tremble-${src}`, 2.6) * tremble * 0.004 * W
		: 0;

	const finalOpacity = opacity * enterOpacity * exitOpacity;
	const transforms = [
		`translate(-50%, ${anchorTranslate(anchor)})`,
		`translate(${(enterX + exitX + trembleX).toFixed(2)}px, ${(enterY + bobY + idleY + talkY).toFixed(2)}px)`,
		`rotate(${(rotate + tilt + idleRot + enterRot).toFixed(3)}deg)`,
		`scale(${(scale * enterScale * exitScale * talkScale * walkScale).toFixed(4)}, ${(scale * enterScale * exitScale * talkScale * walkScale * idleScaleY).toFixed(4)})`,
		flip ? 'scaleX(-1)' : '',
	]
		.filter(Boolean)
		.join(' ');

	// ---- 描边 / 发光 ----
	const filters: string[] = [];
	if (outline) {
		const o = typeof outline === 'object' ? outline : {};
		const color = o.color ?? '#ffffff';
		const width = o.width ?? 3;
		for (const [dx, dy] of [
			[width, 0],
			[-width, 0],
			[0, width],
			[0, -width],
			[width * 0.7, width * 0.7],
			[-width * 0.7, width * 0.7],
			[width * 0.7, -width * 0.7],
			[-width * 0.7, -width * 0.7],
		]) {
			filters.push(`drop-shadow(${dx}px ${dy}px 0 ${color})`);
		}
	}
	if (glow) {
		filters.push(`drop-shadow(0 0 18px ${glow})`);
	}

	const sizeStyle: React.CSSProperties = {
		height: h !== undefined ? `${(h * H).toFixed(1)}px` : undefined,
		width: w !== undefined ? `${(w * W).toFixed(1)}px` : undefined,
		display: 'block',
	};

	const shadowCfg =
		shadow === false ? null : typeof shadow === 'object' ? shadow : {};
	const shadowW = h * H * 0.42 * (shadowCfg?.scale ?? 1);

	return (
		<div
			style={{
				position: 'absolute',
				left: `${(px * W).toFixed(2)}px`,
				top: `${(py * H).toFixed(2)}px`,
				width: 0,
				height: 0,
				zIndex: z,
			}}
		>
			{shadowCfg ? (
				<div
					style={{
						position: 'absolute',
						left: `${(-shadowW / 2).toFixed(2)}px`,
						top: `${(-shadowW * 0.07).toFixed(2)}px`,
						width: `${shadowW.toFixed(2)}px`,
						height: `${(shadowW * 0.14).toFixed(2)}px`,
						background:
							'radial-gradient(ellipse at center, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.28) 45%, rgba(0,0,0,0) 72%)',
						opacity: (shadowCfg.opacity ?? 0.75) * finalOpacity,
						transform: `translateX(${(enterX + exitX + trembleX).toFixed(2)}px)`,
					}}
				/>
			) : null}
			<div
				style={{
					position: 'absolute',
					transformOrigin: anchor === 'top' ? '50% 0%' : '50% 100%',
					transform: transforms,
					opacity: finalOpacity,
					filter: filters.length ? filters.join(' ') : undefined,
					...style,
				}}
			>
				<Img src={asset(currentSrc)} style={sizeStyle} />
			</div>
		</div>
	);
};

/** 便捷写法：把一个点沿着路径移动的包装器（可套任意内容，如图片、组合元素） */
export interface MoverProps {
	/** 起点（归一化坐标） */
	from?: Vec;
	/** 终点 */
	to?: Vec;
	/** 关键帧路径：t 为 0~1 镜头进度 */
	path?: {t: number; x: number; y: number; ease?: Ease}[];
	/** 是否带走路颠簸 */
	walk?: boolean | {bob?: number; tilt?: number; steps?: number};
	/** 位移缓动 */
	ease?: Ease;
	/** 起始帧 / 结束帧（镜头内局部帧） */
	startFrame?: number;
	endFrame?: number;
	children?: React.ReactNode;
}

export const Mover: React.FC<MoverProps> = ({
	from = [0.5, 0.5],
	to,
	path,
	walk = false,
	ease: easeName = 'inOutSine',
	startFrame = 0,
	endFrame,
	children,
}) => {
	const shot = useShot();
	const {width: W, height: H} = useStage();
	const local = shot.local;
	const dur = Math.max(1, shot.duration);
	const end = endFrame ?? dur;

	let px = from[0];
	let py = from[1];
	let bob = 0;
	let tilt = 0;

	if (path && path.length > 0) {
		const sorted = [...path].sort((a, b) => a.t - b.t);
		const p = clamp((local - startFrame) / Math.max(1, end - startFrame));
		const last = sorted.length - 1;
		let prev = sorted[0];
		let cur = sorted[0];
		let k = 0;
		if (p >= sorted[last].t) {
			prev = cur = sorted[last];
		} else if (p > sorted[0].t) {
			for (let i = 1; i < sorted.length; i++) {
				if (p <= sorted[i].t) {
					prev = sorted[i - 1];
					cur = sorted[i];
					k = ease(cur.ease ?? easeName)(
						clamp((p - prev.t) / Math.max(1e-6, cur.t - prev.t)),
					);
					break;
				}
			}
		}
		px = prev.x + (cur.x - prev.x) * k;
		py = prev.y + (cur.y - prev.y) * k;
	} else if (to) {
		const p = progress(local, startFrame, end, easeName);
		px = from[0] + (to[0] - from[0]) * p;
		py = from[1] + (to[1] - from[1]) * p;
	}

	if (walk) {
		const cfg = typeof walk === 'object' ? walk : {};
		const moving = local >= startFrame && local <= end ? 1 : 0;
		const steps = cfg.steps ?? 6;
		const phase = progress(local, startFrame, end, 'linear') * steps;
		bob = -Math.abs(Math.sin(phase * Math.PI)) * (cfg.bob ?? 0.012) * H * moving;
		tilt = Math.sin(phase * Math.PI) * (cfg.tilt ?? 2) * moving;
	}

	return (
		<div
			style={{
				position: 'absolute',
				left: `${(px * W).toFixed(2)}px`,
				top: `${(py * H).toFixed(2)}px`,
				width: 0,
				height: 0,
				transform: `translate(0px, ${bob.toFixed(2)}px) rotate(${tilt.toFixed(3)}deg)`,
			}}
		>
			{children}
		</div>
	);
};
