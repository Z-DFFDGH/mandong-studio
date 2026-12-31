import React from 'react';
import {
	Backdrop,
	Camera,
	Shot,
	Sprite,
	Stage,
	Subtitles,
	VoiceTrack,
} from '@mandong/sdk';
import {tl} from './voice-manifest';

/** 视频规格：宽高与帧率一般不用改，时长跟着配音走 */
export const videoConfig = {
	id: 'Main',
	width: 1920,
	height: 1080,
	fps: tl.fps,
	durationInFrames: tl.total,
};

export const Main: React.FC = () => {
	return (
		<Stage background="#0f1116">
			{/* 配音轨：只需要写一次，它会按时间轴把所有台词音频放好 */}
			<VoiceTrack />

			{/* 镜头：用 lines 覆盖若干句台词，镜头时长自动跟随配音 */}
			<Shot lines={tl.lines.map((l) => l.id)}>
				<Camera from={{zoom: 1}} to={{zoom: 1.08}}>
					{/* 背景：把 bg/ 下的图片路径填进来 */}
					{/* <Backdrop src="bg/room.jpg" kenburns={{from: {zoom: 1.05}, to: {zoom: 1.18}}} /> */}

					{/* 立绘：把 char/ 下的透明底 PNG 填进来 */}
					{/* <Sprite src="char/aya.png" x={0.35} y={1} h={0.85} enter="walk-left" talk="l1" shadow /> */}
				</Camera>
			</Shot>

			{/* 字幕：自动铺全部台词 */}
			<Subtitles />
		</Stage>
	);
};
