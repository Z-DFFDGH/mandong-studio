import React, {createContext, useContext, useMemo} from 'react';
import {AbsoluteFill, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import type {Children, ShotInfo, StageInfo, Transition} from './types';
import {useTimeline} from './timeline';
import {clamp, ease, progress} from './easing';

export const StageContext = createContext<StageInfo>({
	width: 1920,
	height: 1080,
	fps: 30,
});

/** 当前画面尺寸与帧率 */
export const useStage = (): StageInfo => useContext(StageContext);

export const ShotContext = createContext<ShotInfo>({
	from: 0,
	duration: 1,
	local: 0,
});

/** 当前镜头信息：起始帧、时长、镜头内局部帧 */
export const useShot = (): ShotInfo => useContext(ShotContext);

/**
 * 画面舞台：提供尺寸上下文与底色。
 * 一般放在最外层，所有镜头都放在它里面。
 */
export const Stage: React.FC<{
	width?: number;
	height?: number;
	fps?: number;
	background?: string;
	children?: Children;
}> = ({width, height, fps, background = '#000', children}) => {
	const cfg = useVideoConfig();
	const value = useMemo<StageInfo>(
		() => ({
			width: width ?? cfg.width,
			height: height ?? cfg.height,
			fps: fps ?? cfg.fps,
		}),
		[width, height, fps, cfg.width, cfg.height, cfg.fps],
	);
	return (
		<StageContext.Provider value={value}>
			<AbsoluteFill style={{backgroundColor: background}}>
				{children}
			</AbsoluteFill>
		</StageContext.Provider>
	);
};

/** 把工程内 public/ 下的相对路径转成可用地址；http(s)/data: 原样返回 */
export const asset = (p: string): string => {
	if (/^(https?:|data:|blob:|\/)/.test(p)) {
		return p;
	}
	const clean = p.replace(/^\.?\//, '');
	// 实时预览时页面是 file:// 协议，staticFile 只能给出站点根路径（会被解析成 file:///C:/...），
	// 所以预览会把后端资源地址放进 window.__MD_ASSET_BASE__，这里优先用它。
	const base =
		typeof window !== 'undefined' ? (window as unknown as {__MD_ASSET_BASE__?: string}).__MD_ASSET_BASE__ : '';
	if (base) {
		const encoded = clean.split('/').map(encodeURIComponent).join('/');
		return `${String(base).replace(/\/$/, '')}/${encoded}`;
	}
	return staticFile(clean);
};

export interface ShotProps {
	/** 这个镜头覆盖的台词 id（推荐用法：镜头时长自动跟随配音） */
	lines?: string | string[];
	/** 手动指定起始帧（全片绝对帧）。与 lines 二选一 */
	from?: number;
	/** 手动指定时长（帧） */
	durationInFrames?: number;
	/** 镜头前后留白（帧），可写成 {before, after} */
	pad?: number | {before?: number; after?: number};
	/** 入场转场 */
	transition?: Transition;
	/** 转场时长（帧，默认 10） */
	transitionFrames?: number;
	/** 镜头名（仅用于调试显示） */
	name?: string;
	children?: Children;
}

/**
 * 镜头：一段有起止的画面。
 *
 * 推荐写法 —— 让镜头跟着配音走：
 *   <Shot lines={['l1','l2']} pad={{before: 6, after: 10}}> ... </Shot>
 *
 * 帧号约定：镜头内的 SDK 组件使用全片绝对帧；镜头自身的动画（入场、走路、
 * 镜头推拉）以镜头起点为第 0 帧。镜头不要嵌套。
 */
export const Shot: React.FC<ShotProps> = ({
	lines,
	from,
	durationInFrames,
	pad = 0,
	transition = 'none',
	transitionFrames = 10,
	name,
	children,
}) => {
	const frame = useCurrentFrame();
	const tl = useTimeline();
	const {width} = useStage();

	const range = useMemo(() => {
		if (lines !== undefined) {
			const p = typeof pad === 'number' ? {before: pad, after: pad} : pad;
			return tl.span(lines, p);
		}
		if (from === undefined) {
			throw new Error(
				'[Shot] 需要 lines 或 from+durationInFrames 之一。推荐使用 lines。',
			);
		}
		const dur = durationInFrames ?? Math.max(1, tl.total - from);
		return {from, durationInFrames: dur, end: from + dur};
	}, [lines, from, durationInFrames, pad, tl]);

	const {from: f, durationInFrames: d} = range;
	if (frame < f || frame >= f + d) {
		return null;
	}
	const local = frame - f;

	const t = transitionFrames > 0 ? transitionFrames : 1;
	const p = transition === 'none' ? 1 : ease('outCubic')(clamp(local / t));

	let wrapperStyle: React.CSSProperties = {};
	let overlay: React.ReactNode = null;

	if (transition === 'fade') {
		overlay = (
			<AbsoluteFill
				style={{backgroundColor: '#000', opacity: 1 - p, pointerEvents: 'none'}}
			/>
		);
	} else if (transition === 'flash') {
		overlay = (
			<AbsoluteFill
				style={{
					backgroundColor: '#fff',
					opacity: (1 - p) * 0.95,
					pointerEvents: 'none',
				}}
			/>
		);
	} else if (transition === 'slide-left') {
		wrapperStyle = {transform: `translateX(${(1 - p) * width}px)`};
	} else if (transition === 'slide-right') {
		wrapperStyle = {transform: `translateX(${-(1 - p) * width}px)`};
	} else if (transition === 'zoom') {
		wrapperStyle = {transform: `scale(${1.18 - 0.18 * p})`, opacity: p};
	} else if (transition === 'wipe') {
		wrapperStyle = {clipPath: `inset(0 ${(1 - p) * 100}% 0 0)`};
	}

	return (
		<ShotContext.Provider value={{from: f, duration: d, local}}>
			<AbsoluteFill data-shot={name} style={wrapperStyle}>
				{children}
				{overlay}
			</AbsoluteFill>
		</ShotContext.Provider>
	);
};

/** 工具：把「镜头内局部帧」换算成全片绝对帧 */
export const absFrame = (shot: ShotInfo, local: number) => shot.from + local;

/** 工具：镜头内当前进度 0~1（可带缓动） */
export const shotProgress = (
	shot: ShotInfo,
	easeName: Parameters<typeof ease>[0] = 'linear',
) => ease(easeName)(clamp(shot.local / Math.max(1, shot.duration)));

export {progress};
