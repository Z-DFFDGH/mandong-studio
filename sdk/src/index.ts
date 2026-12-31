/**
 * @mandong/sdk —— 立绘动态漫动效组件库
 *
 * 快速上手：
 *   import {Stage, Shot, Camera, Backdrop, Sprite, Subtitles, VoiceTrack, tl} from '@mandong/sdk';
 *
 * 时间轴：tl 来自 src/voice-manifest.ts（由 mj tts 自动生成），包含每句台词的起止帧。
 */

export type {
	BubbleType,
	CamKey,
	CamState,
	Children,
	Ease,
	EnterPreset,
	ExitPreset,
	IdlePreset,
	Key,
	ShotInfo,
	StageInfo,
	Style,
	SubtitleStyle,
	Transition,
	Vec,
	VoiceLine,
	VoiceManifest,
	WalkSpec,
} from './types';

export {
	clamp,
	ease,
	interp,
	lerp,
	noise,
	progress,
	rand,
	tween,
} from './easing';

export {
	createTimeline,
	useTimeline,
	type Timeline,
} from './timeline';

export {
	Stage,
	Shot,
	asset,
	absFrame,
	shotProgress,
	useShot,
	useStage,
	type ShotProps,
} from './Stage';

export {Camera, type CameraProps} from './Camera';
export {Backdrop, type BackdropProps} from './Backdrop';
export {Sprite, Mover, type SpriteProps, type MoverProps} from './Sprite';
export {
	Subtitle,
	Subtitles,
	FONT,
	type SubtitleProps,
	type SubtitlesProps,
} from './Subtitle';
export {Bubble, type BubbleProps} from './Bubble';
export {Title, type TitleProps} from './Title';
export {Fx, Motion, type FxProps, type FxType, type MotionProps} from './Fx';
export {
	VoiceTrack,
	Bgm,
	Sfx,
	type VoiceTrackProps,
	type BgmProps,
	type SfxProps,
} from './Audio';

import type React from 'react';

export interface VideoConfig {
	/** 合成 id */
	id: string;
	width: number;
	height: number;
	fps: number;
	/** 总帧数（一般用 tl.total + 片尾留白） */
	durationInFrames: number;
	/** 默认输入参数 */
	defaultProps?: Record<string, unknown>;
	/** 主组件 */
	component: React.FC<Record<string, never>>;
}

/** 声明视频规格（宽度/高度/帧率/时长/主组件），供 Root.tsx 使用 */
export const defineVideo = (cfg: VideoConfig): VideoConfig => cfg;
