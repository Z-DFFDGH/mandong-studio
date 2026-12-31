import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import type {CamKey, CamState, Children, Ease} from './types';
import {useShot, useStage} from './Stage';
import {clamp, ease, noise} from './easing';

export interface CameraProps {
	/** 起始取景（默认 {zoom:1,x:0.5,y:0.5}） */
	from?: CamState;
	/** 结束取景（默认与 from 相同，即静止） */
	to?: CamState;
	/** 关键帧取景：t 为 0~1 的镜头进度。与 from/to 二选一 */
	keyframes?: CamKey[];
	/** from→to 的缓动（默认 inOutCubic） */
	ease?: Ease;
	/** 手持轻微晃动感 0~1（默认 0.12） */
	shake?: number;
	/** 缓慢漂移感 0~1（默认 0.1） */
	drift?: number;
	/** 冲击帧（镜头内局部帧），在这些帧产生一次衰减震动 */
	hits?: number[];
	/** 冲击强度（默认 1） */
	hitPower?: number;
	/** 冲击震动时长（帧，默认 14） */
	hitFrames?: number;
	children?: Children;
}

const DEFAULTS: Required<CamState> = {zoom: 1, x: 0.5, y: 0.5, rotate: 0};

const merge = (a?: CamState, b?: CamState): Required<CamState> => ({
	zoom: b?.zoom ?? a?.zoom ?? DEFAULTS.zoom,
	x: b?.x ?? a?.x ?? DEFAULTS.x,
	y: b?.y ?? a?.y ?? DEFAULTS.y,
	rotate: b?.rotate ?? a?.rotate ?? DEFAULTS.rotate,
});

/**
 * 摄像机：对内部所有内容做推拉摇移。
 *
 * 取景用「镜头对准画面的哪个点 + 放大倍数」描述：
 *   <Camera from={{zoom:1, x:0.5, y:0.5}} to={{zoom:1.5, x:0.3, y:0.4}} />
 *   表示镜头从全景推到画面左上偏中位置（x=0.3,y=0.4 处）并放大 1.5 倍。
 *
 * 常用手法：
 *   - 缓慢推近：from={{zoom:1}} to={{zoom:1.15}}
 *   - 聚焦角色：to={{zoom:1.6, x:角色x, y:角色上半身y}}
 *   - 冲击：hits={[台词开始帧相对镜头的偏移]} 配合 hitPower
 */
export const Camera: React.FC<CameraProps> = ({
	from,
	to,
	keyframes,
	ease: easeName = 'inOutCubic',
	shake = 0.12,
	drift = 0.1,
	hits = [],
	hitPower = 1,
	hitFrames = 14,
	children,
}) => {
	const frame = useCurrentFrame();
	const shot = useShot();
	const {width: W, height: H} = useStage();
	const local = shot.local;
	const dur = Math.max(1, shot.duration);

	let state: Required<CamState>;
	if (keyframes && keyframes.length > 0) {
		const sorted = [...keyframes].sort((a, b) => a.t - b.t);
		const p = clamp(local / dur);
		const lastIdx = sorted.length - 1;
		let prev = sorted[0];
		let cur = sorted[0];
		let k = 0;
		if (p <= sorted[0].t) {
			prev = cur = sorted[0];
		} else if (p >= sorted[lastIdx].t) {
			prev = cur = sorted[lastIdx];
		} else {
			for (let i = 1; i < sorted.length; i++) {
				if (p <= sorted[i].t) {
					prev = sorted[i - 1];
					cur = sorted[i];
					const span = Math.max(1e-6, cur.t - prev.t);
					k = ease(cur.ease ?? easeName)(clamp((p - prev.t) / span));
					break;
				}
			}
		}
		const a = merge(undefined, prev);
		const b = merge(undefined, cur);
		state = {
			zoom: a.zoom + (b.zoom - a.zoom) * k,
			x: a.x + (b.x - a.x) * k,
			y: a.y + (b.y - a.y) * k,
			rotate: a.rotate + (b.rotate - a.rotate) * k,
		};
	} else {
		const a = merge(undefined, from);
		const b = merge(from, to);
		const k = ease(easeName)(clamp(local / dur));
		state = {
			zoom: a.zoom + (b.zoom - a.zoom) * k,
			x: a.x + (b.x - a.x) * k,
			y: a.y + (b.y - a.y) * k,
			rotate: a.rotate + (b.rotate - a.rotate) * k,
		};
	}

	// 手持晃动 + 漂移
	const sx =
		noise(frame, 'cam-shake-x', 0.9) * shake * 0.006 +
		noise(frame, 'cam-drift-x', 0.08) * drift * 0.03;
	const sy =
		noise(frame, 'cam-shake-y', 0.9) * shake * 0.006 +
		noise(frame, 'cam-drift-y', 0.07) * drift * 0.03;

	// 冲击震动
	let hitX = 0;
	let hitY = 0;
	let hitRot = 0;
	for (const h of hits) {
		const dt = local - h;
		if (dt >= 0 && dt < hitFrames) {
			const decay = Math.pow(1 - dt / hitFrames, 2) * hitPower;
			hitX += noise(frame, `hit-x-${h}`, 2.4) * decay * 0.022;
			hitY += noise(frame, `hit-y-${h}`, 2.4) * decay * 0.022;
			hitRot += noise(frame, `hit-r-${h}`, 2.0) * decay * 1.4;
		}
	}

	const z = state.zoom;
	const tx = z * (W / 2 - state.x * W) + (sx + hitX) * W;
	const ty = z * (H / 2 - state.y * H) + (sy + hitY) * H;

	return (
		<AbsoluteFill
			style={{
				transformOrigin: '50% 50%',
				transform: `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${z.toFixed(4)}) rotate(${(state.rotate + hitRot).toFixed(3)}deg)`,
			}}
		>
			{children}
		</AbsoluteFill>
	);
};
