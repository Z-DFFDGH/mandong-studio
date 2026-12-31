// 配音与渲染面板：台词编辑、配音生成/试听、渲染成片
import React, {useEffect, useRef, useState} from 'react';
import {api, getServerBase, VoiceConfig, VoiceLine, VoiceProfile} from '../api';
import {
	IconDownload,
	IconFilm,
	IconLoader,
	IconMic,
	IconPlay,
	IconPlus,
	IconRefresh,
	IconTrash,
	IconVolume,
	IconX,
} from './Icons';

interface VoiceProps {
	projectId: string;
	refreshKey: number;
	voiceOk: boolean;
	voiceStarting: boolean;
	onStartVoice: () => void;
	onChanged?: () => void;
	onToast?: (text: string, kind?: 'info' | 'ok' | 'error') => void;
}

interface ManifestLine {
	id: string;
	durationSec: number;
	startFrame: number;
	endFrame: number;
}

// 角色色点调色板（按顺序循环使用）
const CHAR_COLORS = ['#7b6cff', '#ff6ba8', '#3ddc97', '#ffb454', '#4cc9f0', '#f97316', '#a78bfa', '#34d399'];

interface CharacterChipProps {
	name: string;
	info?: {voice?: string; speed?: number; color?: string};
	color: string;
	profiles: VoiceProfile[];
	lineCount: number;
	onRename: (next: string) => void;
	onVoice: (voice: string | undefined) => void;
	onDelete: () => void;
}

/** 单个角色卡片：名字可改、音色可选、可删除 */
const CharacterChip: React.FC<CharacterChipProps> = ({
	name,
	info,
	color,
	profiles,
	lineCount,
	onRename,
	onVoice,
	onDelete,
}) => {
	const [draft, setDraft] = useState(name);
	useEffect(() => setDraft(name), [name]);
	const commit = () => {
		const v = draft.trim();
		if (!v || v === name) {
			setDraft(name);
			return;
		}
		onRename(v);
	};
	return (
		<div className="char-chip">
			<span className="char-dot" style={{background: color}} />
			<input
				className="char-name"
				value={draft}
				placeholder="角色名"
				title="角色名，点击即可修改"
				onChange={(e) => setDraft(e.target.value)}
				onBlur={commit}
				onKeyDown={(e) => {
					if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
				}}
			/>
			<select
				className="char-voice"
				value={info?.voice ?? ''}
				title="这个角色的音色"
				onChange={(e) => onVoice(e.target.value || undefined)}
			>
				<option value="">默认音色</option>
				{profiles.map((p) => (
					<option key={p.id} value={p.id}>
						{p.name || p.id}
					</option>
				))}
			</select>
			<span className="char-count" title={`${lineCount} 句台词属于这个角色`}>
				{lineCount} 句
			</span>
			<button className="mini-btn icon" onClick={onDelete} title="删除角色（台词保留，变为未分配）">
				<IconTrash size={12} />
			</button>
		</div>
	);
};

export const VoicePanel: React.FC<VoiceProps> = ({
	projectId,
	refreshKey,
	voiceOk,
	voiceStarting,
	onStartVoice,
	onChanged,
	onToast,
}) => {
	const [config, setConfig] = useState<VoiceConfig | null>(null);
	const [profiles, setProfiles] = useState<VoiceProfile[]>([]);
	const [missing, setMissing] = useState<string[]>([]);
	const [manifestLines, setManifestLines] = useState<ManifestLine[]>([]);
	const [totalFrames, setTotalFrames] = useState(90);
	const [ttsBusy, setTtsBusy] = useState(false);
	const [ttsLine, setTtsLine] = useState<string | null>(null);
	const [renderBusy, setRenderBusy] = useState(false);
	const [renderPct, setRenderPct] = useState(0);
	const [renderStatus, setRenderStatus] = useState('');
	const [hasVideo, setHasVideo] = useState(false);
	const [log, setLog] = useState('');
	const [playing, setPlaying] = useState<string | null>(null);
	const [showVideo, setShowVideo] = useState(false);
	const [videoSrc, setVideoSrc] = useState('');
	const audioRef = useRef<HTMLAudioElement | null>(null);
	const logRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!projectId) return;
		load();
		return () => {
			audioRef.current?.pause();
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [projectId, refreshKey]);

	const load = async () => {
		try {
			const r = await api.get(`/api/projects/${projectId}/voice`);
			setConfig(r.config);
			setProfiles(r.profiles ?? []);
			setMissing(r.missing ?? []);
			setManifestLines(r.manifest?.lines ?? []);
			setTotalFrames(r.manifest?.totalFrames ?? 90);
		} catch (e: any) {
			setLog('加载失败：' + (e?.message ?? e));
		}
		// 是否已有成片
		try {
			const base = await getServerBase();
			const res = await fetch(`${base}/api/projects/${projectId}/video`, {method: 'HEAD'});
			setHasVideo(res.ok);
		} catch {
			/* ignore */
		}
	};

	const saveConfig = async (next: VoiceConfig) => {
		setConfig(next);
		try {
			const r = await api.put(`/api/projects/${projectId}/voice`, next);
			setMissing(r.missing ?? []);
			setManifestLines(r.manifest?.lines ?? []);
			setTotalFrames(r.manifest?.totalFrames ?? 90);
			onChanged?.();
		} catch (e: any) {
			onToast?.('保存失败：' + (e?.message ?? e), 'error');
		}
	};

	const patchLine = (id: string, patch: Partial<VoiceLine>) => {
		if (!config) return;
		setConfig({...config, lines: config.lines.map((l) => (l.id === id ? {...l, ...patch} : l))});
	};

	const commitConfig = () => {
		if (config) saveConfig(config);
	};

	const addLine = async () => {
		if (!config) return;
		const used = new Set(config.lines.map((l) => l.id));
		let n = config.lines.length + 1;
		while (used.has(`l${n}`)) n++;
		const next: VoiceConfig = {
			...config,
			lines: [...config.lines, {id: `l${n}`, text: '', character: ''}],
		};
		await saveConfig(next);
	};

	const removeLine = async (id: string) => {
		if (!config) return;
		await saveConfig({...config, lines: config.lines.filter((l) => l.id !== id)});
	};

	// —— 角色管理 ——
	// 角色列表 = voice.json 里 characters 的 key ∪ 台词里已经用到的角色名（兼容 Agent 写的配置）
	const characters = config?.characters ?? {};
	const characterNames = Array.from(
		new Set([
			...Object.keys(characters),
			...((config?.lines ?? []).map((l) => l.character).filter(Boolean) as string[]),
		]),
	);

	const addCharacter = async () => {
		if (!config) return;
		const chars = {...(config.characters ?? {})};
		let n = Object.keys(chars).length + 1;
		while (chars[`角色${n}`]) n++;
		const name = `角色${n}`;
		// 新角色自动挑一个还没被占用的音色，方便多角色对话直接区分
		const used = new Set(Object.values(chars).map((c) => c?.voice).filter(Boolean));
		const pick = profiles.find((p) => !used.has(p.id))?.id;
		chars[name] = {voice: pick, speed: 1, color: CHAR_COLORS[(characterNames.length + 1) % CHAR_COLORS.length]};
		await saveConfig({...config, characters: chars});
		onToast?.(`已添加角色「${name}」，可以给它改名字、选音色`, 'ok');
	};

	const renameCharacter = async (oldName: string, raw: string) => {
		if (!config) return;
		const chars = {...(config.characters ?? {})};
		let next = raw.slice(0, 20);
		let i = 2;
		while (next !== oldName && (chars[next] || next === oldName)) next = `${raw.slice(0, 16)}${i++}`;
		if (next === oldName) return;
		const info = chars[oldName] ?? {};
		delete chars[oldName];
		chars[next] = info;
		const nextLines = config.lines.map((l) => (l.character === oldName ? {...l, character: next} : l));
		await saveConfig({...config, characters: chars, lines: nextLines});
	};

	const setCharacterVoice = async (name: string, voice: string | undefined) => {
		if (!config) return;
		const chars = {...(config.characters ?? {})};
		chars[name] = {...(chars[name] ?? {}), voice};
		await saveConfig({...config, characters: chars});
	};

	const removeCharacter = async (name: string) => {
		if (!config) return;
		const chars = {...(config.characters ?? {})};
		delete chars[name];
		const nextLines = config.lines.map((l) => (l.character === name ? {...l, character: ''} : l));
		await saveConfig({...config, characters: chars, lines: nextLines});
		onToast?.(`已删除角色「${name}」`, 'ok');
	};

	const doTts = async (lineId?: string) => {
		if (!voiceOk) {
			onToast?.('配音引擎未就绪，正在启动…', 'info');
			onStartVoice();
			return;
		}
		if (lineId) setTtsLine(lineId);
		else setTtsBusy(true);
		setLog(lineId ? `正在重新生成 ${lineId}…` : '正在生成全部配音…');
		try {
			const r = await api.post(`/api/projects/${projectId}/tts`, lineId ? {line: lineId, force: true} : {});
			const failed = (r.results ?? []).filter((x: any) => x.error);
			setLog(
				failed.length
					? `配音完成，但有 ${failed.length} 句失败：\n` + failed.map((x: any) => `${x.id}: ${x.error}`).join('\n')
					: `配音完成，共 ${(r.results ?? []).length} 句。`,
			);
			setMissing(r.missing ?? []);
			setManifestLines(r.manifest?.lines ?? []);
			setTotalFrames(r.manifest?.totalFrames ?? 90);
			onToast?.(failed.length ? `有 ${failed.length} 句配音失败` : '配音已生成', failed.length ? 'error' : 'ok');
			onChanged?.();
		} catch (e: any) {
			setLog('配音失败：' + (e?.message ?? e));
			onToast?.('配音失败：' + (e?.message ?? e), 'error');
		} finally {
			setTtsBusy(false);
			setTtsLine(null);
		}
	};

	const playLine = async (id: string) => {
		if (playing === id) {
			audioRef.current?.pause();
			setPlaying(null);
			return;
		}
		audioRef.current?.pause();
		const base = await getServerBase();
		const a = new Audio(`${base}/api/projects/${projectId}/file/voice/${id}.wav?t=${Date.now()}`);
		audioRef.current = a;
		a.onended = () => setPlaying(null);
		a.onerror = () => {
			setPlaying(null);
			onToast?.('这句还没有可播放的配音', 'error');
		};
		setPlaying(id);
		a.play().catch(() => setPlaying(null));
	};

	const openVideo = async () => {
		const base = await getServerBase();
		setVideoSrc(`${base}/api/projects/${projectId}/video?t=${Date.now()}`);
		setShowVideo(true);
	};

	const doRender = async () => {
		if (renderBusy) return;
		setRenderBusy(true);
		setRenderPct(0);
		setRenderStatus('正在准备渲染…');
		setLog('开始渲染成片…');
		try {
			const r = await api.post(`/api/projects/${projectId}/render`, {});
			const jobId = r.jobId;
			const poll = async (): Promise<void> => {
				const job = await api.get(`/api/render/${jobId}`);
				setRenderPct(job.pct ?? 0);
				if (job.status === 'running') {
					setRenderStatus(`渲染中 ${job.pct ?? 0}%`);
					await new Promise((res) => setTimeout(res, 600));
					return poll();
				}
				if (job.status === 'done') {
					setRenderStatus('渲染完成');
					setHasVideo(true);
					setLog(
						`成片已生成：${job.width}×${job.height} @ ${job.fps}fps，${job.durationInFrames} 帧，` +
							`${Math.round((job.bytes ?? 0) / 1048576 * 10) / 10} MB`,
					);
					onToast?.('成片渲染完成', 'ok');
					onChanged?.();
					openVideo();
					return;
				}
				setRenderStatus('渲染失败');
				setLog('渲染失败：' + (job.error ?? '未知错误'));
				onToast?.('渲染失败', 'error');
			};
			await poll();
		} catch (e: any) {
			setLog('渲染失败：' + (e?.message ?? e));
			onToast?.('渲染失败：' + (e?.message ?? e), 'error');
		} finally {
			setRenderBusy(false);
		}
	};

	useEffect(() => {
		if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
	}, [log]);

	const lines = config?.lines ?? [];
	const fps = config?.fps ?? 30;
	const totalSec = (totalFrames / fps).toFixed(1);
	const width = config?.width ?? 1920;
	const height = config?.height ?? 1080;
	const doneCount = lines.filter((l) => !missing.includes(l.id)).length;

	const durationOf = (id: string) => {
		const m = manifestLines.find((x) => x.id === id);
		return m?.durationSec ? `${m.durationSec.toFixed(2)}s` : '';
	};

	return (
		<div className="voice">
			{/* 配音引擎状态 */}
			<div className="engine-card">
				<div className={`dot ${voiceOk ? 'ok' : voiceStarting ? 'warn' : 'err'}`} />
				<div className="info">
					<div className="title">
						内置配音引擎
						<span style={{fontSize: 11, fontWeight: 400, color: voiceOk ? 'var(--ok)' : 'var(--text-3)'}}>
							{voiceOk ? '已就绪' : voiceStarting ? '正在启动，首次加载模型需要一点时间…' : '未就绪'}
						</span>
					</div>
					<div className="sub">
						{voiceOk
							? `VoiceStudio · 已配置 ${profiles.length} 个音色，软件已自动托管，无需单独打开`
							: '由本软件自动拉起与托管，点右侧按钮可立即启动'}
					</div>
				</div>
				{!voiceOk && (
					<button className="btn sm" onClick={onStartVoice} disabled={voiceStarting}>
						{voiceStarting ? <IconLoader size={13} /> : <IconRefresh size={13} />}
						{voiceStarting ? '启动中…' : '启动配音引擎'}
					</button>
				)}
				{voiceOk && (
					<button className="btn ghost sm icon" onClick={load} title="刷新配音状态">
						<IconRefresh size={14} />
					</button>
				)}
			</div>

			{/* 角色管理：可以添加任意多个角色，每个角色单独配一种音色 */}
			<div className="char-section">
				<div className="voice-toolbar">
					<span style={{fontSize: 12.5, fontWeight: 600}}>角色</span>
					<span style={{fontSize: 11, color: 'var(--text-3)'}}>
						{characterNames.length} 个角色 · 每个角色可单独选音色，台词里再指定是谁说的
					</span>
					<span style={{flex: 1}} />
					<button className="btn sm" onClick={addCharacter} disabled={!config} title="添加一个新角色">
						<IconPlus size={13} />
						添加角色
					</button>
				</div>
				{characterNames.length === 0 ? (
					<div className="empty-tip small">
						还没有角色。点右上角「添加角色」，可以为每个角色分配不同音色，再在台词里选择说话的角色。
					</div>
				) : (
					<div className="char-grid">
						{characterNames.map((name, i) => (
							<CharacterChip
								key={name}
								name={name}
								info={characters[name]}
								color={characters[name]?.color ?? CHAR_COLORS[i % CHAR_COLORS.length]}
								profiles={profiles}
								lineCount={lines.filter((l) => l.character === name).length}
								onRename={(next) => renameCharacter(name, next)}
								onVoice={(v) => setCharacterVoice(name, v)}
								onDelete={() => removeCharacter(name)}
							/>
						))}
					</div>
				)}
			</div>

			{/* 台词列表 */}
			<div className="voice-body">
				<div className="voice-toolbar">
					<span style={{fontSize: 12.5, fontWeight: 600}}>台词</span>
					<span style={{fontSize: 11, color: 'var(--text-3)'}}>
						{lines.length} 句 · 已配音 {doneCount}/{lines.length}
					</span>
					<span style={{flex: 1}} />
					<button className="btn sm" onClick={addLine} disabled={!config}>
						<IconPlus size={13} />
						加台词
					</button>
					<button
						className="btn primary sm"
						onClick={() => doTts()}
						disabled={ttsBusy || lines.length === 0}
					>
						{ttsBusy ? <IconLoader size={13} /> : <IconMic size={13} />}
						{ttsBusy ? '配音中…' : '生成全部配音'}
					</button>
				</div>

				{lines.length === 0 && (
					<div className="empty-tip">
						还没有台词
						<br />
						可以在对话里让 Agent 帮你写，或点右上角「加台词」
					</div>
				)}

				{lines.map((l) => {
					const isMissing = missing.includes(l.id);
					const dur = durationOf(l.id);
					return (
						<div key={l.id} className="line-card">
							<div className="line-head">
								<span className="line-id">{l.id}</span>
								<select
									className="line-char"
									value={l.character ?? ''}
									title="这句台词是谁说的"
									onChange={(e) => {
										if (!config) return;
										const next = {
											...config,
											lines: config.lines.map((x) =>
												x.id === l.id ? {...x, character: e.target.value} : x,
											),
										};
										saveConfig(next);
									}}
								>
									<option value="">无角色</option>
									{characterNames.map((n) => (
										<option key={n} value={n}>
											{n}
										</option>
									))}
									{l.character && !characterNames.includes(l.character) && (
										<option value={l.character}>{l.character}</option>
									)}
								</select>
								<select
									className="line-voice"
									value={l.voice ?? ''}
									title={
										l.character && characters[l.character]?.voice
											? `不单独指定时跟随角色「${l.character}」的音色`
											: '选择音色'
									}
									onChange={(e) => {
										if (!config) return;
										const v = e.target.value || undefined;
										const next = {
											...config,
											lines: config.lines.map((x) => (x.id === l.id ? {...x, voice: v} : x)),
										};
										saveConfig(next);
									}}
								>
									<option value="">
										{l.character && characters[l.character]?.voice ? '跟随角色音色' : '默认音色'}
									</option>
									{profiles.map((p) => (
										<option key={p.id} value={p.id}>
											{p.name || p.id}
										</option>
									))}
								</select>
								<span style={{flex: 1}} />
								{dur && <span style={{fontSize: 10.5, color: 'var(--text-3)'}}>{dur}</span>}
								<span className={`line-badge ${isMissing ? 'miss' : 'done'}`}>
									{isMissing ? '未配音' : '已配音'}
								</span>
							</div>
							<textarea
								className="line-text"
								value={l.text}
								placeholder="输入这句台词…"
								rows={2}
								onChange={(e) => patchLine(l.id, {text: e.target.value})}
								onBlur={commitConfig}
							/>
							<div className="line-actions">
								<button
									className="mini-btn"
									onClick={() => playLine(l.id)}
									disabled={isMissing}
									title={isMissing ? '还没有配音' : '试听'}
								>
									{playing === l.id ? <IconVolume size={12} /> : <IconPlay size={11} />}
									{playing === l.id ? '停止' : '试听'}
								</button>
								<button
									className="mini-btn"
									onClick={() => doTts(l.id)}
									disabled={ttsBusy || ttsLine === l.id}
									title="重新生成这一句的配音"
								>
									{ttsLine === l.id ? <IconLoader size={12} /> : <IconMic size={12} />}
									重配
								</button>
								<button
									className="mini-btn"
									onClick={() => removeLine(l.id)}
									title="删除这句台词"
								>
									<IconTrash size={12} />
								</button>
							</div>
						</div>
					);
				})}
			</div>

			{/* 渲染导出 */}
			<div className="render-card">
				<div className="render-head">
					<IconFilm size={15} style={{color: '#b7adff'}} />
					<span className="t">渲染成片</span>
					<span className="s">
						{width}×{height} · {fps}fps · {totalSec}s
					</span>
					<span style={{flex: 1}} />
					{hasVideo && !renderBusy && (
						<button className="btn sm" onClick={openVideo}>
							<IconPlay size={12} />
							播放成片
						</button>
					)}
				</div>
				<button
					className="btn primary"
					onClick={doRender}
					disabled={renderBusy}
					style={{width: '100%'}}
				>
					{renderBusy ? <IconLoader size={14} /> : <IconDownload size={14} />}
					{renderBusy ? renderStatus || '渲染中…' : '渲染成片 (MP4)'}
				</button>
				{renderBusy && (
					<div className="progress">
						<div style={{width: `${renderPct}%`}} />
					</div>
				)}
				{log && (
					<div className="render-log" ref={logRef}>
						{log}
					</div>
				)}
			</div>

			{/* 成片播放弹窗 */}
			{showVideo && (
				<div
					className="modal-mask"
					onMouseDown={(e) => {
						if (e.target === e.currentTarget) setShowVideo(false);
					}}
				>
					<div className="video-modal">
						{videoSrc && <video controls autoPlay src={videoSrc} style={{width: '100%'}} />}
						<div className="vm-foot">
							<button className="btn" onClick={() => setShowVideo(false)}>
								<IconX size={14} />
								关闭
							</button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
};
