// Remotion 实时预览：加载后端编译的 ESM 模块，用 @remotion/player 播放
import React, {useEffect, useState} from 'react';
import {Player} from '@remotion/player';
import {api, getServerBase} from '../api';

// 把 react/remotion/@mandong/sdk 注入 window.__MD_RUNTIME__，供编译产物 import
import * as ReactNS from 'react';
import * as JsxRuntimeNS from 'react/jsx-runtime';
import * as JsxDevRuntimeNS from 'react/jsx-dev-runtime';
import * as ReactDOMNS from 'react-dom';
import * as RemotionNS from 'remotion';
import * as SDKNS from '@mandong/sdk';

declare global {
	interface Window {
		__MD_RUNTIME__: Record<string, unknown>;
	}
}

const ensureRuntime = () => {
	if (!window.__MD_RUNTIME__) {
		window.__MD_RUNTIME__ = {
			react: ReactNS,
			// 自动 JSX 转换会 import 'react/jsx-runtime' 里的 jsx/jsxs/Fragment，必须注入真正的 jsx-runtime 模块
			'react/jsx-runtime': JsxRuntimeNS,
			'react/jsx-dev-runtime': JsxDevRuntimeNS,
			'react-dom': ReactDOMNS,
			'react-dom/client': ReactDOMNS,
			remotion: RemotionNS,
			'@mandong/sdk': SDKNS,
		};
	}
};

interface PreviewProps {
	projectId: string;
	refreshKey: number;
}

/** 预览运行期错误兜底：把真正的报错显示出来，而不是只留一个空白/⚠️ */
class PreviewBoundary extends React.Component<
	{children: React.ReactNode; resetKey: string},
	{error: Error | null}
> {
	state = {error: null as Error | null};
	static getDerivedStateFromError(error: Error) {
		return {error};
	}
	componentDidCatch(error: Error) {
		console.error('[preview] 渲染出错:', error);
	}
	componentDidUpdate(prev: {resetKey: string}) {
		if (prev.resetKey !== this.props.resetKey && this.state.error) {
			this.setState({error: null});
		}
	}
	render() {
		if (this.state.error) {
			return (
				<div className="center-state">
					<div className="err-title">预览渲染出错</div>
					<div className="err-body">{String(this.state.error?.message ?? this.state.error)}</div>
					<div style={{fontSize: 11.5, color: 'var(--text-3)', marginTop: 8}}>
						可以让 Agent 修复，或切到「代码」页签检查 src/Main.tsx
					</div>
				</div>
			);
		}
		return this.props.children;
	}
}

export const Preview: React.FC<PreviewProps> = ({projectId, refreshKey}) => {
	const [entry, setEntry] = useState<{Main?: React.FC; default?: React.FC; videoConfig?: any} | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);

	useEffect(() => {
		if (!projectId) return;
		let cancelled = false;
		(async () => {
			setLoading(true);
			setError(null);
			try {
				ensureRuntime();
				await api.post(`/api/projects/${projectId}/compile`);
				const base = await getServerBase();
				// 让 SDK 里的 asset('char/x.png') 指到后端提供的工程 public 目录，
				// 否则在 file:// 页面里会被解析成 file:///C:/char/x.png 而加载失败
				(window as any).__MD_ASSET_BASE__ = `${base}/api/projects/${projectId}/file`;
				const url = `${base}/api/projects/${projectId}/preview.js?t=${Date.now()}-${refreshKey}`;
				const mod = (await import(/* @vite-ignore */ url)) as any;
				if (cancelled) return;
				setEntry(mod);
			} catch (e: any) {
				if (!cancelled) setError(String(e?.message ?? e));
			} finally {
				if (!cancelled) setLoading(false);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [projectId, refreshKey]);

	if (loading) {
		return (
			<div className="center-state">
				<div className="spinner" />
				<div>正在编译预览…</div>
			</div>
		);
	}

	if (error) {
		return (
			<div className="center-state">
				<div className="err-title">预览编译失败</div>
				<div className="err-body">{error}</div>
			</div>
		);
	}

	if (!entry) {
		return (
			<div className="center-state">
				<div>暂无内容</div>
			</div>
		);
	}

	const cfg = entry.videoConfig ?? {id: 'Main', width: 1920, height: 1080, fps: 30, durationInFrames: 90};
	const Main = entry.Main ?? entry.default;
	if (!Main) {
		return (
			<div className="center-state">
				<div className="err-title">无法找到 Main 组件</div>
				<div>请确认 src/Main.tsx 导出了 Main 组件</div>
			</div>
		);
	}

	return (
		<PreviewBoundary resetKey={`${projectId}-${refreshKey}`}>
			<Player
				key={`${projectId}-${refreshKey}`}
				component={Main as React.FC}
				durationInFrames={Math.max(1, cfg.durationInFrames ?? 90)}
				fps={cfg.fps ?? 30}
				compositionWidth={cfg.width ?? 1920}
				compositionHeight={cfg.height ?? 1080}
				style={{width: '100%', height: '100%'}}
				controls
				autoPlay
				loop
				acknowledgeRemotionLicense
			/>
		</PreviewBoundary>
	);
};
