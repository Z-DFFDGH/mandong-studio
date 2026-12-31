/**
 * @mandong/sdk —— 立绘动态漫动效组件库（基于 Remotion）
 *
 * 设计原则：
 * 1. 坐标全部归一化：x / y 取 0~1（相对画面宽高），尺寸用「占画面高度的比例」。
 * 2. 时间轴由配音时长驱动：先写台词 → 生成配音 → 时间轴自动确定，代码里不要写死帧数。
 * 3. 帧号一律是「全片绝对帧」。镜头内的动画（入场、走路、镜头运动）以镜头起点为 0。
 */

import type {CSSProperties, ReactNode} from 'react';

/** 二维点或区间：[x, y] */
export type Vec = [number, number];

/** 缓动名，或自定义缓动函数（输入 0~1，输出 0~1） */
export type Ease =
	| 'linear'
	| 'in'
	| 'out'
	| 'inOut'
	| 'inQuad'
	| 'outQuad'
	| 'inOutQuad'
	| 'inCubic'
	| 'outCubic'
	| 'inOutCubic'
	| 'inQuart'
	| 'outQuart'
	| 'inOutQuart'
	| 'outQuint'
	| 'inOutQuint'
	| 'inExpo'
	| 'outExpo'
	| 'inOutExpo'
	| 'inOutSine'
	| 'outBack'
	| 'inBack'
	| 'outElastic'
	| 'outBounce'
	| ((t: number) => number);

/** 关键帧：t 为 0~1 的进度，value 为数值或数值数组 */
export interface Key<T = number> {
	/** 进度 0~1（相对镜头时长） */
	t: number;
	value: T;
	/** 到达该关键帧所用的缓动（作用于「上一帧 → 本帧」这一段） */
	ease?: Ease;
}

/** 镜头/背景的取景状态 */
export interface CamState {
	/** 放大倍数，1 = 原始大小 */
	zoom?: number;
	/** 镜头对准的画面归一化坐标（0.5, 0.5 = 正中） */
	x?: number;
	/** 镜头对准的画面归一化坐标 */
	y?: number;
	/** 旋转角度（度） */
	rotate?: number;
}

export interface CamKey extends CamState {
	/** 进度 0~1 */
	t: number;
	ease?: Ease;
}

/** 台词行（由 mj tts 生成，勿手改） */
export interface VoiceLine {
	id: string;
	text: string;
	/** 角色名（可选） */
	character?: string;
	/** 使用的音色 profile id */
	voice?: string;
	/** 音频在 public 下的路径，如 voice/l1.wav */
	file?: string;
	/** 音频时长（秒） */
	durationSec: number;
	/** 起始帧（全片绝对帧） */
	startFrame: number;
	/** 结束帧（不含） */
	endFrame: number;
	/** 时长（帧） */
	frames: number;
}

export interface VoiceManifest {
	fps: number;
	lines: VoiceLine[];
	totalFrames: number;
}

/** 走路规格 */
export interface WalkSpec {
	/** 起点（锚点归一化坐标） */
	from: Vec;
	/** 终点 */
	to: Vec;
	/** 开始帧（相对镜头起点，默认 0） */
	startFrame?: number;
	/** 结束帧（相对镜头起点，默认镜头结束） */
	endFrame?: number;
	/** 上下颠簸幅度（占画面高度比例，默认 0.012） */
	bob?: number;
	/** 左右摇摆角度（度，默认 2） */
	tilt?: number;
	/** 全程步数（默认按距离自动） */
	steps?: number;
	/** 位移缓动 */
	ease?: Ease;
}

export type EnterPreset =
	| 'none'
	| 'fade'
	| 'pop'
	| 'slide-left'
	| 'slide-right'
	| 'slide-up'
	| 'slide-down'
	| 'walk-left'
	| 'walk-right'
	| 'drop'
	| 'zoom';

export type ExitPreset = 'none' | 'fade' | 'slide-left' | 'slide-right' | 'zoom';

export type IdlePreset = 'none' | 'breath' | 'sway' | 'float';

export type SubtitleStyle = 'manga' | 'soft' | 'clean' | 'narration' | 'neon';

export type BubbleType =
	| 'speech'
	| 'thought'
	| 'shout'
	| 'whisper'
	| 'narration'
	| 'system';

export type Transition =
	| 'none'
	| 'fade'
	| 'flash'
	| 'slide-left'
	| 'slide-right'
	| 'zoom'
	| 'wipe';

export interface StageInfo {
	width: number;
	height: number;
	fps: number;
}

export interface ShotInfo {
	/** 镜头起始帧（全片绝对帧） */
	from: number;
	/** 镜头时长（帧） */
	duration: number;
	/** 镜头内局部帧（0 起） */
	local: number;
}

export type Style = CSSProperties;
export type Children = ReactNode;
