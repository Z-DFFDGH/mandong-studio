import React from 'react';
import {Audio, Sequence, useCurrentFrame} from 'remotion';
import {asset} from './Stage';
import {useTimeline} from './timeline';
import {clamp} from './easing';

export interface VoiceTrackProps {
	/** 整体音量 0~1（默认 1） */
	volume?: number;
	/** 只播放这些台词；不填则全部 */
	only?: string[];
	/** 整体延后（帧） */
	offset?: number;
}

/**
 * 配音轨：按配音清单把所有台词音频放到对应时间点。
 * 一般放在 <Stage> 里、镜头之外，只需要写一次。
 */
export const VoiceTrack: React.FC<VoiceTrackProps> = ({
	volume = 1,
	only,
	offset = 0,
}) => {
	const tl = useTimeline();
	const list = only ? only.map((id) => tl.at(id)) : tl.lines;
	return (
		<>
			{list
				.filter((l) => !!l.file)
				.map((l) => (
					<Sequence
						key={l.id}
						from={Math.max(0, l.startFrame + offset)}
						durationInFrames={Math.max(1, l.frames)}
						name={`voice:${l.id}`}
					>
						<Audio src={asset(l.file as string)} volume={volume} />
					</Sequence>
				))}
		</>
	);
};

export interface BgmProps {
	/** 音乐路径（public 下相对路径，如 bgm/theme.mp3） */
	src: string;
	/** 基础音量 0~1（默认 0.28） */
	volume?: number;
	/** 有人说话时压低到多少（默认 0.12）；不填则不压低 */
	duckTo?: number;
	/** 压低/恢复的过渡帧数（默认 8） */
	duckFrames?: number;
	/** 循环播放（默认 true） */
	loop?: boolean;
	/** 淡入帧数（默认 20） */
	fadeIn?: number;
	/** 淡出帧数（默认 30） */
	fadeOut?: number;
	/** 从第几秒开始播 */
	startFromSec?: number;
}

/**
 * 背景音乐：可自动在有人说话时压低（ducking）。
 *
 *   <Bgm src="bgm/calm.mp3" volume={0.3} duckTo={0.12} />
 */
export const Bgm: React.FC<BgmProps> = ({
	src,
	volume = 0.28,
	duckTo = 0.12,
	duckFrames = 8,
	loop = true,
	fadeIn = 20,
	fadeOut = 30,
	startFromSec = 0,
}) => {
	const frame = useCurrentFrame();
	const tl = useTimeline();

	return (
		<Audio
			src={asset(src)}
			loop={loop}
			startFrom={Math.round(startFromSec * tl.fps)}
			volume={(f) => {
				const fade =
					clamp(f / Math.max(1, fadeIn)) *
					clamp((tl.total - f) / Math.max(1, fadeOut));
				if (duckTo === undefined) {
					return volume * fade;
				}
				const speaking = tl.speaking(f);
				let duck = 1;
				if (speaking) {
					const dIn = clamp((f - speaking.startFrame) / duckFrames);
					const dOut = clamp((speaking.endFrame - f) / duckFrames);
					duck = 1 - (1 - duckTo / Math.max(0.0001, volume)) * Math.min(dIn, dOut);
				}
				return Math.max(0, volume * fade * clamp(duck));
			}}
		/>
	);
};

export interface SfxProps {
	/** 音效路径（public 下相对路径） */
	src: string;
	/** 播放时刻（全片绝对帧） */
	at: number;
	/** 音量 0~1（默认 0.6） */
	volume?: number;
	/** 持续帧数（不填则播到结尾） */
	durationInFrames?: number;
	/** 播放速率（默认 1） */
	playbackRate?: number;
}

/**
 * 音效：在指定帧播放一段音频。
 *
 *   <Sfx src="sfx/whoosh.mp3" at={tl.startOf('l2') - 6} volume={0.5} />
 */
export const Sfx: React.FC<SfxProps> = ({
	src,
	at,
	volume = 0.6,
	durationInFrames,
	playbackRate = 1,
}) => {
	return (
		<Sequence
			from={Math.max(0, at)}
			durationInFrames={durationInFrames}
			name={`sfx:${src}`}
		>
			<Audio src={asset(src)} volume={volume} playbackRate={playbackRate} />
		</Sequence>
	);
};
