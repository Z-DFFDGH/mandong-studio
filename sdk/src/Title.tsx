import React from 'react';
import {useCurrentFrame} from 'remotion';
import {useShot, useStage} from './Stage';
import {FONT} from './Subtitle';
import {clamp, ease} from './easing';

export interface TitleProps {
	/** 主文字 */
	text: string;
	/** 副标题（可选） */
	sub?: string;
	/** 位置 */
	position?:
		| 'top-left'
		| 'top-center'
		| 'top-right'
		| 'bottom-left'
		| 'center';
	/** 起始帧（全片绝对帧，默认当前镜头起点） */
	from?: number;
	/** 结束帧（全片绝对帧，默认当前镜头结束） */
	to?: number;
	/** 样式：time = 时间地点角标；chapter = 章节大标题；caption = 说明标签 */
	style?: 'time' | 'chapter' | 'caption';
	/** 字号占画面高度比例 */
	size?: number;
	color?: string;
	stroke?: string;
	/** 入场动画 */
	animate?: 'none' | 'fade' | 'slide' | 'typewriter';
	/** 层级 */
	z?: number;
}

/**
 * 标题/角标：时间地点、章节名、说明文字。
 *
 *   <Title text="星期五" position="top-left" style="time" />
 *   <Title text="第一章 · 相遇" sub="第一章" position="center" style="chapter" animate="fade" />
 */
export const Title: React.FC<TitleProps> = ({
	text,
	sub,
	position = 'top-left',
	from,
	to,
	style = 'time',
	size,
	color,
	stroke,
	animate = 'fade',
	z = 30,
}) => {
	const frame = useCurrentFrame();
	const shot = useShot();
	const {width: W, height: H} = useStage();

	const start = from ?? shot.from;
	const end = to ?? shot.from + shot.duration;
	if (frame < start || frame >= end) {
		return null;
	}

	const fontSize = (size ?? (style === 'chapter' ? 0.1 : style === 'time' ? 0.07 : 0.04)) * H;
	const p = clamp((frame - start) / 12);
	const e = ease('outCubic')(p);

	const pos: React.CSSProperties = {};
	const m = H * 0.05;
	if (position === 'top-left') {
		Object.assign(pos, {left: m * 1.2, top: m, alignItems: 'flex-start'});
	} else if (position === 'top-center') {
		Object.assign(pos, {left: 0, right: 0, top: m, alignItems: 'center'});
	} else if (position === 'top-right') {
		Object.assign(pos, {right: m * 1.2, top: m, alignItems: 'flex-end'});
	} else if (position === 'bottom-left') {
		Object.assign(pos, {left: m * 1.2, bottom: m, alignItems: 'flex-start'});
	} else {
		Object.assign(pos, {
			left: 0,
			right: 0,
			top: '50%',
			transform: 'translateY(-50%)',
			alignItems: 'center',
		});
	}

	const shown =
		animate === 'typewriter'
			? text.slice(0, Math.max(1, Math.ceil(clamp((frame - start) / 20) * text.length)))
			: text;

	const anim: React.CSSProperties =
		animate === 'fade'
			? {opacity: e}
			: animate === 'slide'
				? {opacity: e, transform: `translateX(${-(1 - e) * W * 0.04}px)`}
				: {};

	const baseText: React.CSSProperties =
		style === 'caption'
			? {
					color: color ?? '#ffffff',
					background: 'rgba(0,0,0,0.5)',
					padding: `${fontSize * 0.25}px ${fontSize * 0.7}px`,
					borderRadius: fontSize * 0.25,
					fontWeight: 600,
				}
			: {
					color: color ?? '#ffffff',
					WebkitTextStroke: `${fontSize * (style === 'chapter' ? 0.12 : 0.16)}px ${stroke ?? '#141414'}`,
					paintOrder: 'stroke fill',
					textShadow: '0 4px 12px rgba(0,0,0,0.5)',
					fontWeight: 900,
					letterSpacing: style === 'chapter' ? 6 : 3,
				};

	return (
		<div
			style={{
				position: 'absolute',
				display: 'flex',
				flexDirection: 'column',
				fontFamily: FONT,
				fontSize,
				lineHeight: 1.2,
				zIndex: z,
				...pos,
				...anim,
			}}
		>
			{sub ? (
				<div
					style={{
						fontSize: fontSize * 0.42,
						fontWeight: 700,
						color: '#ffd166',
						WebkitTextStroke: `${fontSize * 0.05}px rgba(0,0,0,0.85)`,
						paintOrder: 'stroke fill',
						marginBottom: fontSize * 0.15,
						letterSpacing: 4,
					}}
				>
					{sub}
				</div>
			) : null}
			<div style={baseText}>{shown}</div>
		</div>
	);
};
