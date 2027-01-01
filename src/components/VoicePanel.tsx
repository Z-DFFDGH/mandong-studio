// 配音与渲染面板：台词编辑、配音生成/试听、渲染成片
import React, {useEffect, useRef, useState} from 'react';
import {api, getServerBase, VoiceConfig, VoiceLine, VoiceProfile} from '../api';
import {
	IconAlert,
	IconDownload,
	IconFilm,
	IconInfo,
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
	const [cloud, setCloud] = useState<any>(null);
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
	// 克隆音色
	const [cloneOpen, setCloneOpen] = useState(false);
	const [cloneName, setCloneName] = useState('');
	const [cloneFile, setCloneFile] = useState<File | null>(null);
	const [cloneRefText, setCloneRefText] = useState('');
	const [cloneBusy, setCloneBusy] = useState(false);
	const [cloneError, setCloneError] = useState('');
	const [previewing, setPreviewing] = useState<string | null>(null);
	const [confirmDel, setConfirmDel] = useState<string | null>(null);
	// 模型许可确认（VoiceStudio 对非商业模型的本地门控）
	const [licence, setLicence] = useState<any>(null);
	const [licenceBusy, setLicenceBusy] = useState(false);
	const audioRef = useRef<HTMLAudioElement | null>(null);
	const previewAudioRef = useRef<HTMLAudioElement | null>(null);
	const logRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!projectId) return;
		load();
		return () => {
			audioRef.current?.pause();
			previewAudioRef.current?.pause();
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [projectId, refreshKey]);

	const load = async () => {
		try {
			const r = await api.get(`/api/projects/${projectId}/voice`);
			setConfig(r.config);
			setProfiles(r.profiles ?? []);
			setCloud(r.cloud ?? null);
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
		const pick = allVoices.find((p) => !used.has(p.id))?.id;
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

	// —— 克隆音色（上传原音频复刻音色） ——
	const openClone = () => {
		setCloneError('');
		setCloneOpen(true);
	};

	const closeClone = () => {
		if (cloneBusy) return;
		previewAudioRef.current?.pause();
		setPreviewing(null);
		setCloneOpen(false);
	};

	const submitClone = async () => {
		if (!cloneFile) {
			setCloneError('请先选择一段原音频');
			return;
		}
		if (!cloneName.trim()) {
			setCloneError('请给这个音色起个名字');
			return;
		}
		if (!cloneRefText.trim()) {
			setCloneError('请填写「参考文本」：原音频里逐字说的那句话，引擎需要它来对齐音色。');
			return;
		}
		setCloneBusy(true);
		setCloneError('');
		try {
			const r = await api.cloneVoice({name: cloneName.trim(), file: cloneFile, refText: cloneRefText.trim()});
			setCloneOpen(false);
			setCloneName('');
			setCloneFile(null);
			setCloneRefText('');
			await load();
			onToast?.(`音色「${r?.profile?.name ?? cloneName.trim()}」已克隆，可在角色里选用`, 'ok');
		} catch (e: any) {
			setCloneError(String(e?.message ?? e));
		} finally {
			setCloneBusy(false);
		}
	};

	const previewProfile = (p: VoiceProfile) => {
		if (!p.audioUrl) return;
		if (previewing === p.id) {
			previewAudioRef.current?.pause();
			setPreviewing(null);
			return;
		}
		previewAudioRef.current?.pause();
		const a = new Audio(p.audioUrl);
		previewAudioRef.current = a;
		a.onended = () => setPreviewing(null);
		a.onerror = () => {
			setPreviewing(null);
			onToast?.('试听失败：找不到参考音频', 'error');
		};
		setPreviewing(p.id);
		a.play().catch(() => setPreviewing(null));
	};

	const deleteProfile = async (p: VoiceProfile) => {
		if (confirmDel !== p.id) {
			setConfirmDel(p.id);
			setTimeout(() => setConfirmDel((cur) => (cur === p.id ? null : cur)), 3000);
			return;
		}
		setConfirmDel(null);
		try {
			await api.del(`/api/voice/profiles/${encodeURIComponent(p.id)}`);
			await load();
			onToast?.(`已删除音色「${p.name || p.id}」`, 'ok');
		} catch (e: any) {
			onToast?.('删除失败：' + (e?.message ?? e), 'error');
		}
	};

	const formatSize = (bytes: number) => {
		if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
		return `${Math.max(1, Math.round(bytes / 1024))} KB`;
	};

	const doTts = async (lineId?: string) => {
		if (!voiceOk && !cloudUsable) {
			onToast?.('配音引擎未就绪，正在启动…', 'info');
			onStartVoice();
			return;
		}
		if (lineId) setTtsLine(lineId);
		else setTtsBusy(true);
		setLog(lineId ? `正在重新生成 ${lineId}…` : voiceOk ? '正在生成全部配音…' : '正在生成全部配音（云端 TTS）…');
		try {
			const r = await api.post(`/api/projects/${projectId}/tts`, lineId ? {line: lineId, force: true} : {});
			const failed = (r.results ?? []).filter((x: any) => x.error);
			const licFail = failed.find((x: any) => isLicenceError(x.error));
			if (licFail) fetchLicence(licenceRepoOf(licFail.error));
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
			if (isLicenceError(e?.message)) fetchLicence(licenceRepoOf(e?.message));
			setLog('配音失败：' + (e?.message ?? e));
			onToast?.('配音失败：' + (e?.message ?? e), 'error');
		} finally {
			setTtsBusy(false);
			setTtsLine(null);
		}
	};

	// —— 模型许可确认：非商业类模型（如 OmniVoice）首次使用需本地接受一次，否则 TTS 403 ——
	const isLicenceError = (msg: unknown) => /model_licence_required|Licence not accepted/i.test(String(msg ?? ''));
	// 从报错里解析是哪个模型要许可（如 k2-fsa/OmniVoice 或回退 tokenizer）
	const licenceRepoOf = (msg: unknown) =>
		String(msg ?? '').match(/Licence not accepted for ([\w.+-]+\/[\w.-]+)/)?.[1] ?? '';

	const fetchLicence = async (repo?: string) => {
		try {
			const q = repo ? `?repo=${encodeURIComponent(repo)}` : '';
			const r = await api.get(`/api/voice/licence${q}`);
			setLicence(r?.ok ? r : null);
		} catch {
			/* 引擎未就绪时静默，等下次配音报错再查 */
		}
	};

	const acceptLicence = async (retry?: () => void) => {
		if (licenceBusy) return;
		setLicenceBusy(true);
		try {
			const r = await api.post('/api/voice/licence/accept', {repo: licence?.repo_id ?? 'k2-fsa/OmniVoice'});
			if (r?.ok) {
				setLicence(r);
				onToast?.('模型许可已接受，继续配音', 'ok');
				retry?.();
			} else {
				onToast?.(r?.error || '许可接受失败', 'error');
			}
		} catch (e: any) {
			onToast?.('许可接受失败：' + (e?.message ?? e), 'error');
		} finally {
			setLicenceBusy(false);
		}
	};

	// 本地引擎就绪后主动查一次许可状态，让用户在配音前就看到提示
	useEffect(() => {
		if (voiceOk) fetchLicence();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [voiceOk]);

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

	// —— 云端配音通道（与本地引擎并行的备用/主力配音方式） ——
	const cloudUsable = !!cloud?.configured && cloud?.mode !== 'local';
	const cloudOnly = !!cloud?.configured && cloud?.mode === 'cloud';
	// 云端预置音色（硅基流动 CosyVoice2 系列，跟随设置里的模型名拼出完整音色 id）
	const CLOUD_PRESETS = [
		{id: 'alex', name: 'Alex · 沉稳男声'},
		{id: 'benjamin', name: 'Benjamin · 甜润男声'},
		{id: 'charles', name: 'Charles · 磁性男声'},
		{id: 'david', name: 'David · 沙哑男声'},
		{id: 'anna', name: 'Anna · 沉稳女声'},
		{id: 'bella', name: 'Bella · 热情女声'},
		{id: 'claire', name: 'Claire · 温柔女声'},
		{ id: 'diana', name: 'Diana · 直播女声' },
	];
	const cloudPresetVoices: VoiceProfile[] = cloudUsable
		? CLOUD_PRESETS.map((v) => ({
				id: `${cloud.model ?? 'FunAudioLLM/CosyVoice2-0.5B'}:${v.id}`,
				name: `${v.name}（云端）`,
			}))
		: [];
	// 音色下拉统一数据源：本地音色（含克隆）在前，云端预置音色在后
	const allVoices = [...profiles, ...cloudPresetVoices];

	const durationOf = (id: string) => {
		const m = manifestLines.find((x) => x.id === id);
		return m?.durationSec ? `${m.durationSec.toFixed(2)}s` : '';
	};

	return (
		<div className="voice">
			{/* 配音引擎状态 */}
			<div className="engine-card">
				<div className={`dot ${voiceOk ? 'ok' : cloudUsable ? 'ok' : voiceStarting ? 'warn' : 'err'}`} />
				<div className="info">
					<div className="title">
						内置配音引擎
						<span style={{fontSize: 11, fontWeight: 400, color: voiceOk || cloudUsable ? 'var(--ok)' : 'var(--text-3)'}}>
							{voiceOk
								? '已就绪'
								: cloudOnly
									? '已停用 · 使用云端配音'
									: cloudUsable
										? '未启动 · 云端配音可用'
										: voiceStarting
											? '正在启动，首次加载模型需要一点时间…'
											: '未就绪'}
						</span>
					</div>
					<div className="sub">
						{voiceOk
							? `VoiceStudio · 已配置 ${profiles.length} 个音色，软件已自动托管，无需单独打开`
							: cloudOnly
								? `云端 TTS（${cloud?.model ?? '未配置模型'}）· 不依赖本地引擎，直接生成配音即可`
								: cloudUsable
									? `本地引擎未启动，配音将走云端 TTS（${cloud?.model ?? ''}）；也可点右侧按钮启动本地引擎`
									: '由本软件自动拉起与托管，点右侧按钮可立即启动'}
					</div>
				</div>
				{!voiceOk && !cloudOnly && (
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

			{/* 模型许可确认提示：非商业模型首次使用需接受一次许可 */}
			{licence?.required && !licence?.accepted && (
				<div
					style={{
						border: '1px solid var(--warn)',
						borderRadius: 10,
						padding: '10px 12px',
						margin: '0 0 10px',
						display: 'flex',
						gap: 10,
						alignItems: 'center',
					}}
				>
					<IconAlert size={15} style={{color: 'var(--warn)', flexShrink: 0}} />
					<div style={{flex: 1, fontSize: 12}}>
						<b>需要接受模型许可（{licence.repo_id}）</b>
						<div style={{color: 'var(--text-3)', marginTop: 2}}>
							该模型采用 {licence.license ?? '非商业许可'}，仅限非商业用途。接受一次后即可正常使用本地配音。
						</div>
					</div>
					<button className="btn primary sm" disabled={licenceBusy} onClick={() => acceptLicence(() => doTts())}>
						{licenceBusy ? <IconLoader size={13} /> : null}
						接受许可
					</button>
				</div>
			)}

			{/* 角色管理：可以添加任意多个角色，每个角色单独配一种音色 */}
			<div className="char-section">
				<div className="voice-toolbar">
					<span style={{fontSize: 12.5, fontWeight: 600}}>角色</span>
					<span style={{fontSize: 11, color: 'var(--text-3)'}}>
						{characterNames.length} 个角色 · 每个角色可单独选音色，台词里再指定是谁说的
					</span>
					<span style={{flex: 1}} />
					<button
						className="btn sm"
						onClick={openClone}
						disabled={!voiceOk}
						title={
							voiceOk
								? '上传一段原音频，复刻出这个人的音色'
								: cloudUsable
									? '克隆音色需要本地配音引擎（云端配音暂不支持克隆）'
									: '配音引擎就绪后即可克隆音色'
						}
					>
						<IconMic size={13} />
						克隆音色
					</button>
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
								profiles={allVoices}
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
								{allVoices.map((p) => (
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

			{/* 克隆音色弹窗 */}
			{cloneOpen && (
				<div
					className="modal-mask"
					onMouseDown={(e) => {
						if (e.target === e.currentTarget) closeClone();
					}}
				>
					<div className="modal clone-modal">
						<h3>克隆音色</h3>
						<p className="hint">
							上传一段原音频（你自己或已获授权的真人声音），引擎会复刻这个音色；之后在角色里选用它，这个角色说的话就是原音频的声音。
						</p>
						<div className="clone-fields">
							<label className="clone-field">
								<span>音色名称</span>
								<input
									className="input"
									value={cloneName}
									placeholder="例如：女主 · 小雨"
									maxLength={40}
									onChange={(e) => setCloneName(e.target.value)}
								/>
							</label>
							<div className="clone-field">
								<span>原音频</span>
								<label className={`clone-drop${cloneFile ? ' has-file' : ''}`}>
									<input
										type="file"
										accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg"
										onChange={(e) => {
											const f = e.target.files?.[0] ?? null;
											setCloneFile(f);
											if (f && !cloneName.trim()) setCloneName(f.name.replace(/\.[^.]+$/, '').slice(0, 40));
										}}
									/>
									{cloneFile ? (
										<>
											<IconVolume size={14} />
											<span className="clone-file-name">{cloneFile.name}</span>
											<span className="clone-file-size">{formatSize(cloneFile.size)}</span>
											<span className="clone-file-change">重新选择</span>
										</>
									) : (
										<>
											<IconMic size={14} />
											<span>点击选择音频文件</span>
											<span className="clone-file-size">wav / mp3 / m4a / flac / ogg</span>
										</>
									)}
								</label>
							</div>
							<label className="clone-field">
								<span>参考文本（必填）</span>
								<textarea
									className="input"
									rows={2}
									value={cloneRefText}
									placeholder="原音频里逐字说的那句话（必填，必须和音频内容一致）"
									onChange={(e) => setCloneRefText(e.target.value)}
								/>
							</label>
							<div className="clone-tips">
								<IconInfo size={13} />
								<span>
									建议 5–15 秒、单人说话、无背景音乐和噪音；参考文本要按音频内容逐字填写（标点可忽略）。克隆大约需要几秒到几十秒。
								</span>
							</div>
							{cloneError && (
								<div className="clone-error">
									<IconAlert size={13} />
									<span>{cloneError}</span>
								</div>
							)}
							{cloneBusy && (
								<div className="clone-busy">
									<IconLoader size={13} />
									<span>正在分析音频并创建音色，请稍等…</span>
								</div>
							)}
						</div>
						<div className="modal-actions">
							<button className="btn ghost" onClick={closeClone} disabled={cloneBusy}>
								取消
							</button>
							<button
								className="btn primary"
								onClick={submitClone}
								disabled={cloneBusy || !cloneFile || !cloneName.trim() || !cloneRefText.trim()}
							>
								{cloneBusy ? '克隆中…' : '开始克隆'}
							</button>
						</div>

						{profiles.length > 0 && (
							<div className="clone-list">
								<div className="clone-list-title">已有音色（{profiles.length}）</div>
								<div className="clone-list-body">
									{profiles.map((p) => (
										<div key={p.id} className="clone-item">
											<span className={`kind-badge${p.kind === 'clone' ? ' clone' : ''}`}>
												{p.kind === 'clone' ? '克隆' : p.kind === 'design' ? '设计' : '音色'}
											</span>
											<span className="clone-item-name" title={p.name || p.id}>
												{p.name || p.id}
											</span>
											<span style={{flex: 1}} />
											{p.audioUrl && (
												<button
													className="mini-btn"
													onClick={() => previewProfile(p)}
													title="试听参考音频"
												>
													{previewing === p.id ? <IconVolume size={12} /> : <IconPlay size={11} />}
													{previewing === p.id ? '停止' : '试听'}
												</button>
											)}
											<button
												className={`mini-btn${confirmDel === p.id ? ' danger' : ''}`}
												onClick={() => deleteProfile(p)}
												title={confirmDel === p.id ? '再点一次确认删除' : '删除这个音色'}
											>
												<IconTrash size={12} />
												{confirmDel === p.id ? '确认删除？' : ''}
											</button>
										</div>
									))}
								</div>
							</div>
						)}
					</div>
				</div>
			)}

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
