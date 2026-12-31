import React from 'react';
import {AbsoluteFill, Img, useCurrentFrame} from 'remotion';
import type {CamKey, CamState, Ease, Style} from './types';
import {asset, useShot, useStage} from './Stage';
import {clamp, ease} from './easing';

export interface BackdropProps {
	/** 图片路径（public 下相对路径，如 bg/room.jpg） */
	src: string;
	/** 填充方式（默认 cover 铺满） */
	fit?: 'cover' | 'contain';
	/** 缓慢推拉平移（Ken Burns）：从 from 状态过渡到 to 状态 */
	kenburns?: {from?: CamState; to?: CamState; ease?: Ease};
	/** 关键帧取景（与 kenburns 二选一），t 为 0~1 镜头进度 */
	keyframes?: CamKey[];
	/** 额外放大倍数，用于给镜头晃动留出边距（默认 1.06） */
	overscan?: number;
	/** 高斯模糊（px） */
	blur?: number;
	/** 亮度 1 = 原样 */
	brightness?: number;
	/** 对比度 1 = 原样 */
	contrast?: number;
	/** 饱和度 1 = 原样 */
	saturate?: number;
	/** 色相旋转（度） */
	hueRotate?: number;
	/** 叠加颜色（如 '#1b2a4a' 压暗、'#ffd6e7' 粉调） */
	tint?: string;
	/** 叠加颜色不透明度 0~1 */
	tintOpacity?: number;
	/** 整体不透明度 */
	opacity?: number;
	style?: Style;
}

/**
 * 背景层：一张铺满画面的图片，支持缓慢推拉平移（Ken Burns）与调色。
 *
 *   <Backdrop src="bg/room.jpg" kenburns={{from:{zoom:1.05}, to:{zoom:1.2, x:0.4, y:0.45}}} />
 *
 * 想做「多层视差」时，可以叠两张 Backdrop，让远景的推拉幅度小于近景。
 */
export const Backdrop: React.FC<BackdropProps> = ({
	src,
	fit = 'cover',
	kenburns,
	keyframes,
	overscan = 1.06,
	blur,
	brightness,
	contrast,
	saturate,
	hueRotate,
	tint,
	tintOpacity = 0.25,
	opacity = 1,
	style,
}) => {
	const frame = useCurrentFrame();
	const shot = useShot();
	const {width: W, height: H} = useStage();
	const local = shot.local;
	const dur = Math.max(1, shot.duration);
	const p = clamp(local / dur);

	const DEF: Required<CamState> = {zoom: 1, x: 0.5, y: 0.5, rotate: 0};
	let state: Required<CamState> = DEF;

	if (keyframes && keyframes.length > 0) {
		const sorted = [...keyframes].sort((a, b) => a.t - b.t);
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
					k = ease(cur.ease ?? 'inOutCubic')(
						clamp((p - prev.t) / Math.max(1e-6, cur.t - prev.t)),
					);
					break;
				}
			}
		}
		const a: Required<CamState> = {...DEF, ...prev};
		const b: Required<CamState> = {...DEF, ...cur};
		state = {
			zoom: a.zoom + (b.zoom - a.zoom) * k,
			x: a.x + (b.x - a.x) * k,
			y: a.y + (b.y - a.y) * k,
			rotate: a.rotate + (b.rotate - a.rotate) * k,
		};
	} else if (kenburns) {
		const a: Required<CamState> = {...DEF, ...(kenburns.from ?? {})};
		const b: Required<CamState> = {...DEF, ...(kenburns.to ?? kenburns.from ?? {})};
		const k = ease(kenburns.ease ?? 'inOutSine')(p);
		state = {
			zoom: a.zoom + (b.zoom - a.zoom) * k,
			x: a.x + (b.x - a.x) * k,
			y: a.y + (b.y - a.y) * k,
			rotate: a.rotate + (b.rotate - a.rotate) * k,
		};
	}

	const z = state.zoom * overscan;
	const tx = z * (W / 2 - state.x * W);
	const ty = z * (H / 2 - state.y * H);

	const filters: string[] = [];
	if (blur) {
		filters.push(`blur(${blur}px)`);
	}
	if (brightness !== undefined) {
		filters.push(`brightness(${brightness})`);
	}
	if (contrast !== undefined) {
		filters.push(`contrast(${contrast})`);
	}
	if (saturate !== undefined) {
		filters.push(`saturate(${saturate})`);
	}
	if (hueRotate !== undefined) {
		filters.push(`hue-rotate(${hueRotate}deg)`);
	}

	return (
		<AbsoluteFill
			style={{
				opacity,
				transformOrigin: '50% 50%',
				transform: `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${z.toFixed(4)}) rotate(${state.rotate.toFixed(3)}deg)`,
				filter: filters.length ? filters.join(' ') : undefined,
				...style,
			}}
			data-frame={frame}
		>
			<Img
				src={asset(src)}
				style={{
					width: '100%',
					height: '100%',
					objectFit: fit,
					display: 'block',
				}}
			/>
			{tint ? (
				<AbsoluteFill
					style={{backgroundColor: tint, opacity: tintOpacity}}
				/>
			) : null}
		</AbsoluteFill>
	);
};
