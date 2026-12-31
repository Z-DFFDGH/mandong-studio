import React from 'react';
import {useCurrentFrame} from 'remotion';
import type {Style, SubtitleStyle} from './types';
import {useShot, useStage} from './Stage';
import {useTimeline} from './timeline';
import {clamp} from './easing';

/** 字幕/文字统一字体栈（优先系统黑体，避免渲染时缺字） */
export const FONT =
	'"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Source Han Sans SC", "Heiti SC", sans-serif';

interface StyleDef {
	color: string;
	stroke: string;
	strokeWidth: number;
	weight: number;
	shadow?: string;
	background?: string;
	letterSpacing?: number;
}

const STYLES: Record<SubtitleStyle, StyleDef> = {
	// 白字 + 粗黑描边（最常见的漫画字幕）
	manga: {
		color: '#ffffff',
		stroke: '#111111',
		strokeWidth: 0.16,
		weight: 900,
		shadow: '0 4px 10px rgba(0,0,0,0.55)',
	},
	// 白字 + 深色柔和描边（参考视频里那种偏文艺的字幕）
	soft: {
		color: '#ffffff',
		stroke: '#1f4a3a',
		strokeWidth: 0.14,
		weight: 900,
		shadow: '0 3px 8px rgba(0,0,0,0.45)',
	},
	// 干净：细描边 + 阴影
	clean: {
		color: '#ffffff',
		stroke: 'rgba(0,0,0,0.85)',
		strokeWidth: 0.08,
		weight: 700,
		shadow: '0 2px 6px rgba(0,0,0,0.6)',
	},
	// 旁白：半透明底条
	narration: {
		color: '#ffffff',
		stroke: 'rgba(0,0,0,0.6)',
		strokeWidth: 0.04,
		weight: 600,
		background: 'rgba(0,0,0,0.45)',
	},
	// 霓虹发光
	neon: {
		color: '#eaffff',
		stroke: '#0b3a4a',
		strokeWidth: 0.1,
		weight: 800,
		shadow: '0 0 14px rgba(80,220,255,0.9)',
	},
};

export interface SubtitleProps {
	/** 台词 id：文字与时间都取自配音清单（推荐） */
	line?: string;
	/** 手动指定文字（配合 from/to） */
	text?: string;
	/** 手动起始帧（全片绝对帧） */
	from?: number;
	/** 手动结束帧（全片绝对帧，不含） */
	to?: number;
	/** 字幕样式 */
	style?: SubtitleStyle;
	/** 位置 */
	position?: 'bottom' | 'top' | 'center';
	/** 字号占画面高度比例（默认 0.058） */
	size?: number;
	/** 最大宽度占画面宽度比例（默认 0.86） */
	maxWidth?: number;
	/** 逐字出现 */
	typewriter?: boolean;
	/** 逐字出现占整句时长的比例（默认 0.5） */
	typewriterRatio?: number;
	/** 显示说话人标签 */
	speaker?: string;
	/** 说话人标签颜色 */
	speakerColor?: string;
	/** 覆盖颜色 */
	color?: string;
	/** 覆盖描边颜色 */
	stroke?: string;
	/** 覆盖描边粗细（相对字号的比例） */
	strokeWidth?: number;
	/** 距离画面边缘的留白占画面高度比例（默认 0.06） */
	margin?: number;
	css?: Style;
}

/**
 * 字幕：一句台词的字幕。
 *
 *   <Subtitle line="l1" />                        // 跟随配音
 *   <Subtitle text="（内心独白）" from={0} to={45} style="narration" position="center" />
 *
 * 一般不需要逐句写，直接用 <Subtitles /> 自动铺全部台词。
 */
export const Subtitle: React.FC<SubtitleProps> = ({
	line,
	text,
	from,
	to,
	style = 'manga',
	position = 'bottom',
	size = 0.058,
	maxWidth = 0.86,
	typewriter = false,
	typewriterRatio = 0.5,
	speaker,
	speakerColor = '#ffd166',
	color,
	stroke,
	strokeWidth,
	margin = 0.06,
	css,
}) => {
	const frame = useCurrentFrame();
	const tl = useTimeline();
	const {width: W, height: H} = useStage();

	let content = text ?? '';
	let start = from ?? 0;
	let end = to ?? tl.total;
	if (line) {
		const l = tl.at(line);
		content = text ?? l.text;
		start = from ?? l.startFrame;
		end = to ?? l.endFrame;
	}
	if (frame < start || frame >= end) {
		return null;
	}

	const def = STYLES[style];
	const fontSize = size * H;
	const shown = typewriter
		? content.slice(
				0,
				Math.max(
					1,
					Math.ceil(
						clamp((frame - start) / Math.max(1, (end - start) * typewriterRatio)) *
							content.length,
					),
				),
			)
		: content;

	const posStyle: React.CSSProperties =
		position === 'bottom'
			? {bottom: `${margin * H}px`}
			: position === 'top'
				? {top: `${margin * H}px`}
				: {top: '50%', transform: 'translateY(-50%)'};

	const sw = (strokeWidth ?? def.strokeWidth) * fontSize;

	return (
		<div
			style={{
				position: 'absolute',
				left: 0,
				right: 0,
				display: 'flex',
				flexDirection: 'column',
				alignItems: 'center',
				justifyContent: 'center',
				pointerEvents: 'none',
				...posStyle,
				...css,
			}}
		>
			{speaker ? (
				<div
					style={{
						fontFamily: FONT,
						fontWeight: 800,
						fontSize: fontSize * 0.5,
						color: speakerColor,
						WebkitTextStroke: `${fontSize * 0.06}px rgba(0,0,0,0.85)`,
						paintOrder: 'stroke fill',
						marginBottom: fontSize * 0.12,
						letterSpacing: 2,
					}}
				>
					{speaker}
				</div>
			) : null}
			<div
				style={{
					fontFamily: FONT,
					fontWeight: def.weight,
					fontSize,
					lineHeight: 1.28,
					color: color ?? def.color,
					WebkitTextStroke: `${sw}px ${stroke ?? def.stroke}`,
					paintOrder: 'stroke fill',
					textShadow: def.shadow,
					textAlign: 'center',
					maxWidth: `${maxWidth * W}px`,
					padding: def.background ? `${fontSize * 0.18}px ${fontSize * 0.6}px` : 0,
					background: def.background,
					borderRadius: def.background ? fontSize * 0.2 : 0,
					letterSpacing: def.letterSpacing ?? 1,
					whiteSpace: 'pre-wrap',
				}}
			>
				{shown}
			</div>
		</div>
	);
};

export interface SubtitlesProps
	extends Omit<SubtitleProps, 'line' | 'text' | 'from' | 'to' | 'speaker'> {
	/** 只显示这些台词；不填则显示全部 */
	only?: string[];
	/** 是否显示说话人（取台词的 character 字段） */
	showSpeaker?: boolean;
	/** 字幕之间的最小间隔（帧），间隔内不显示上一句 */
	holdFrames?: number;
}

/**
 * 自动字幕：把配音清单里的全部台词按时间铺好（最常用）。
 *
 *   <Subtitles style="manga" />
 */
export const Subtitles: React.FC<SubtitlesProps> = ({
	only,
	showSpeaker = false,
	holdFrames = 0,
	...rest
}) => {
	const frame = useCurrentFrame();
	const tl = useTimeline();
	const shot = useShot();
	const list = only ? only.map((id) => tl.at(id)) : tl.lines;
	const cur = list.find(
		(l) =>
			frame >= l.startFrame &&
			frame < Math.max(l.endFrame, Math.min(l.endFrame + holdFrames, shot.from + shot.duration)),
	);
	if (!cur) {
		return null;
	}
	return (
		<Subtitle
			{...rest}
			line={cur.id}
			speaker={showSpeaker ? cur.character : undefined}
		/>
	);
};
