import React from 'react';
import {Composition} from 'remotion';
import {Main, videoConfig} from './Main';

export const Root: React.FC = () => {
	return (
		<Composition
			id={videoConfig.id}
			component={Main}
			durationInFrames={videoConfig.durationInFrames}
			fps={videoConfig.fps}
			width={videoConfig.width}
			height={videoConfig.height}
		/>
	);
};
