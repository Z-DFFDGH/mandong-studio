import React from 'react';
import {useCurrentFrame} from 'remotion';
import type {BubbleType} from './types';
import {useShot, useStage} from './Stage';
import {FONT} from './Subtitle';
import {clamp, ease, rand} from './easing';

export interface BubbleProps {
	/** 气泡类型 */
	type?: BubbleType;
	/** 文字（可用 \n 换行） */
	text: string;
	/** 气泡中心水平位置 0~1（默认 0.5） */
	x?: number;
	/** 气泡中心垂直位置 0~1（默认 0.28） */
	y?: number;
	/** 尾巴朝向（指向说话的人），none 表示没有尾巴 */
	tail?: 'left' | 'right' | 'bottom' | 'top' | 'none';
	/** 起始帧（全片绝对帧，默认当前镜头起点） */
	from?: number;
	/** 结束帧（全片绝对帧，默认当前镜头结束） */
	to?: number;
	/** 字号占画面高度比例（默认 0.042） */
	size?: number;
	/** 最大宽度占画面宽度比例（默认 0.46） */
	maxWidth?: number;
	/** 气泡底色 */
	color?: string;
	/** 文字颜色 */
	textColor?: string;
	/** 入场弹一下（默认 true） */
	pop?: boolean;
	/** 逐字出现 */
	typewriter?: boolean;
	/** 整体旋转（度） */
	rotate?: number;
	/** 层级 */
	z?: number;
}

const charWidth = (ch: string) =>
	/[\u2E80-\u9FFF\uFF00-\uFFEF\u3000-\u303F]/.test(ch) ? 1 : 0.56;

const textWidth = (s: string, fontSize: number) =>
	[...s].reduce((acc, ch) => acc + charWidth(ch), 0) * fontSize;

/**
 * 气泡：对话气泡、内心独白、喊叫、旁白框等。
 *
 *   <Bubble type="speech" text="早上好！" x={0.68} y={0.24} tail="left" />
 *   <Bubble type="thought" text="（他怎么还没来……）" x={0.3} y={0.22} tail="bottom" />
 *   <Bubble type="narration" text="深夜的街道，空无一人。" x={0.5} y={0.16} />
 */
export const Bubble: React.FC<BubbleProps> = ({
	type = 'speech',
	text,
	x = 0.5,
	y = 0.28,
	tail = 'bottom',
	from,
	to,
	size = 0.042,
	maxWidth = 0.46,
	color,
	textColor,
	pop = true,
	typewriter = false,
	rotate = 0,
	z = 20,
}) => {
	const frame = useCurrentFrame();
	const shot = useShot();
	const {width: W, height: H} = useStage();

	const start = from ?? shot.from;
	const end = to ?? shot.from + shot.duration;
	if (frame < start || frame >= end) {
		return null;
	}

	const fontSize = size * H;
	const lines = text.split('\n');
	const padX = fontSize * 0.9;
	const padY = fontSize * 0.6;
	const rawW = Math.max(...lines.map((l) => textWidth(l, fontSize)));
	const boxW = Math.min(maxWidth * W, rawW + padX * 2);
	const boxH = lines.length * fontSize * 1.42 + padY * 2;

	const enterP = clamp((frame - start) / 8);
	const scale = pop ? 0.6 + 0.4 * ease('outBack')(enterP) : 1;
	const shown = typewriter
		? text.slice(0, Math.max(1, Math.ceil(clamp((frame - start) / 24) * text.length)))
		: text;

	const palette = {
		speech: {bg: '#ffffff', border: '#1a1a1a', fg: '#1a1a1a', bw: Math.max(3, fontSize * 0.09)},
		thought: {bg: '#ffffff', border: '#1a1a1a', fg: '#333333', bw: Math.max(3, fontSize * 0.08)},
		shout: {bg: '#ffffff', border: '#1a1a1a', fg: '#111111', bw: Math.max(4, fontSize * 0.12)},
		whisper: {bg: 'rgba(255,255,255,0.92)', border: '#555555', fg: '#444444', bw: 2},
		narration: {bg: 'rgba(255,255,255,0.94)', border: '#1a1a1a', fg: '#1a1a1a', bw: Math.max(3, fontSize * 0.08)},
		system: {bg: 'rgba(10,18,30,0.82)', border: '#59d8ff', fg: '#d8f6ff', bw: 2},
	}[type];

	const bg = color ?? palette.bg;
	const fg = textColor ?? palette.fg;

	const tailSize = fontSize * 0.7;
	const tailStyle = (): React.CSSProperties => {
		if (tail === 'none' || type === 'narration' || type === 'system') {
			return {display: 'none'};
		}
		const base: React.CSSProperties = {
			position: 'absolute',
			width: 0,
			height: 0,
		};
		const b = palette.border;
		if (tail === 'bottom') {
			return {
				...base,
				left: boxW * 0.3,
				bottom: -tailSize,
				borderLeft: `${tailSize * 0.6}px solid transparent`,
				borderRight: `${tailSize * 0.6}px solid transparent`,
				borderTop: `${tailSize}px solid ${bg}`,
				filter: `drop-shadow(0 ${palette.bw}px 0 ${b})`,
			};
		}
		if (tail === 'top') {
			return {
				...base,
				left: boxW * 0.3,
				top: -tailSize,
				borderLeft: `${tailSize * 0.6}px solid transparent`,
				borderRight: `${tailSize * 0.6}px solid transparent`,
				borderBottom: `${tailSize}px solid ${bg}`,
			};
		}
		if (tail === 'left') {
			return {
				...base,
				left: -tailSize * 0.9,
				top: boxH * 0.55,
				borderTop: `${tailSize * 0.6}px solid transparent`,
				borderBottom: `${tailSize * 0.6}px solid transparent`,
				borderRight: `${tailSize}px solid ${bg}`,
			};
		}
		return {
			...base,
			right: -tailSize * 0.9,
			top: boxH * 0.55,
			borderTop: `${tailSize * 0.6}px solid transparent`,
			borderBottom: `${tailSize * 0.6}px solid transparent`,
			borderLeft: `${tailSize}px solid ${bg}`,
		};
	};

	const radius =
		type === 'thought'
			? '50%'
			: type === 'narration'
				? 0
				: type === 'shout'
					? fontSize * 0.2
					: fontSize * 0.75;

	// 喊叫：爆炸形
	const spikes = 18;
	const burstPoints: string[] = [];
	if (type === 'shout') {
		for (let i = 0; i < spikes * 2; i++) {
			const ang = (i / (spikes * 2)) * Math.PI * 2;
			const outer = i % 2 === 0;
			const jitter = 0.88 + rand(`burst-${i}`) * 0.3;
			const rx = (boxW / 2 + fontSize * 0.9) * (outer ? 1.12 : 0.92) * jitter;
			const ry = (boxH / 2 + fontSize * 0.7) * (outer ? 1.18 : 0.9) * jitter;
			burstPoints.push(
				`${(boxW / 2 + Math.cos(ang) * rx).toFixed(1)},${(boxH / 2 + Math.sin(ang) * ry).toFixed(1)}`,
			);
		}
	}

	return (
		<div
			style={{
				position: 'absolute',
				left: `${(x * W - boxW / 2).toFixed(2)}px`,
				top: `${(y * H - boxH / 2).toFixed(2)}px`,
				width: `${boxW.toFixed(2)}px`,
				height: `${boxH.toFixed(2)}px`,
				transform: `scale(${scale.toFixed(4)}) rotate(${rotate}deg)`,
				transformOrigin: '50% 50%',
				zIndex: z,
			}}
		>
			{type === 'shout' ? (
				<svg
					width={boxW + fontSize * 2.4}
					height={boxH + fontSize * 2}
					style={{
						position: 'absolute',
						left: -fontSize * 1.2,
						top: -fontSize,
						overflow: 'visible',
					}}
				>
					<polygon
						points={burstPoints.join(' ')}
						fill={bg}
						stroke={palette.border}
						strokeWidth={palette.bw}
						strokeLinejoin="round"
					/>
				</svg>
			) : (
				<div
					style={{
						position: 'absolute',
						inset: 0,
						background: bg,
						border: `${palette.bw}px ${type === 'whisper' ? 'dashed' : 'solid'} ${palette.border}`,
						borderRadius: radius,
						boxShadow:
							type === 'system'
								? '0 0 18px rgba(89,216,255,0.35)'
								: '0 6px 18px rgba(0,0,0,0.28)',
					}}
				/>
			)}
			{type === 'narration' ? (
				<div
					style={{
						position: 'absolute',
						inset: palette.bw * 1.6,
						border: `${Math.max(1, palette.bw * 0.4)}px solid ${palette.border}`,
					}}
				/>
			) : null}
			{type === 'thought' && tail !== 'none'
				? [0, 1, 2].map((i) => {
						const r = fontSize * (0.34 - i * 0.08);
						const basePos =
							tail === 'bottom'
								? {left: boxW * 0.28 - r, top: boxH + i * fontSize * 0.42}
								: tail === 'top'
									? {left: boxW * 0.28 - r, top: -r * 2 - i * fontSize * 0.42}
									: tail === 'left'
										? {left: -r * 2 - i * fontSize * 0.4, top: boxH * 0.6 - r}
										: {left: boxW + i * fontSize * 0.4, top: boxH * 0.6 - r};
						return (
							<div
								key={i}
								style={{
									position: 'absolute',
									...basePos,
									width: r * 2,
									height: r * 2,
									borderRadius: '50%',
									background: bg,
									border: `${palette.bw}px solid ${palette.border}`,
								}}
							/>
						);
					})
				: null}
			<div style={tailStyle()} />
			<div
				style={{
					position: 'absolute',
					inset: 0,
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center',
					textAlign: 'center',
					fontFamily: FONT,
					fontWeight: type === 'shout' ? 900 : type === 'whisper' ? 500 : 700,
					fontSize,
					lineHeight: 1.42,
					color: fg,
					padding: `0 ${padX * 0.6}px`,
					whiteSpace: 'pre-wrap',
					fontStyle: type === 'whisper' ? 'italic' : 'normal',
				}}
			>
				{shown}
			</div>
		</div>
	);
};
