// 主界面：项目侧栏 + 对话/素材/配音/代码工作区 + 实时预览
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {api, HealthInfo, Project} from './api';
import appIcon from './assets/app-icon.png';
import {Chat, ChatEntry} from './components/Chat';
import {Preview} from './components/Preview';
import {Assets} from './components/Assets';
import {VoicePanel} from './components/VoicePanel';
import {CodePanel} from './components/CodePanel';
import {SettingsModal} from './components/Settings';
import {
	IconAlert,
	IconChat,
	IconCode,
	IconFilm,
	IconImage,
	IconMic,
	IconPlus,
	IconRefresh,
	IconSettings,
	IconSparkles,
	IconTrash,
	IconX,
} from './components/Icons';

type Tab = 'chat' | 'assets' | 'voice' | 'code';

interface ToastItem {
	id: number;
	kind: 'info' | 'ok' | 'error';
	text: string;
}

const TABS: {key: Tab; label: string; icon: React.ReactNode}[] = [
	{key: 'chat', label: '对话', icon: <IconChat size={14} />},
	{key: 'assets', label: '素材', icon: <IconImage size={14} />},
	{key: 'voice', label: '配音 · 渲染', icon: <IconMic size={14} />},
	{key: 'code', label: '代码', icon: <IconCode size={14} />},
];

const App: React.FC = () => {
	const [projects, setProjects] = useState<Project[]>([]);
	const [currentId, setCurrentId] = useState<string | null>(null);
	const [entriesByProject, setEntriesByProject] = useState<Record<string, ChatEntry[]>>({});
	// Agent 运行状态按工程隔离：切换工程时不会把别的工程正在跑的任务状态带过来
	const [busyByProject, setBusyByProject] = useState<Record<string, boolean>>({});
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [tab, setTab] = useState<Tab>('chat');
	const [refreshKey, setRefreshKey] = useState(0);
	const [health, setHealth] = useState<HealthInfo | null>(null);
	const [voiceStarting, setVoiceStarting] = useState(false);
	const [initError, setInitError] = useState('');
	const [toasts, setToasts] = useState<ToastItem[]>([]);

	// 新建工程弹窗
	const [createOpen, setCreateOpen] = useState(false);
	const [newName, setNewName] = useState('');
	const [creating, setCreating] = useState(false);
	const [deleting, setDeleting] = useState<Project | null>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const toastSeq = useRef(0);
	// 页签滑动指示器：测量当前页签的位置与宽度
	const tabsRef = useRef<HTMLDivElement>(null);
	const [indicator, setIndicator] = useState({x: 0, w: 0});

	const current = projects.find((p) => p.id === currentId) ?? null;
	const entries = currentId ? entriesByProject[currentId] ?? [] : [];

	const toast = useCallback((text: string, kind: ToastItem['kind'] = 'info') => {
		const id = ++toastSeq.current;
		setToasts((t) => [...t, {id, kind, text}]);
		setTimeout(() => {
			setToasts((t) => t.filter((x) => x.id !== id));
		}, 4200);
	}, []);

	const loadProjects = useCallback(async () => {
		try {
			const r = await api.get('/api/projects');
			const list: Project[] = r.projects ?? [];
			setProjects(list);
			setCurrentId((prev) => {
				if (prev && list.some((p) => p.id === prev)) return prev;
				return list[0]?.id ?? null;
			});
			setInitError('');
		} catch (e: any) {
			setInitError(String(e?.message ?? e));
		}
	}, []);

	const loadHealth = useCallback(async () => {
		try {
			const h = await api.health();
			setHealth(h);
			return h;
		} catch {
			return null;
		}
	}, []);

	useEffect(() => {
		loadProjects();
		loadHealth();
		const timer = setInterval(loadHealth, 8000);
		return () => clearInterval(timer);
	}, [loadProjects, loadHealth]);

	// 切到某个工程时，从服务端拉取该工程的历史对话（重开软件后也能看到之前的记录）
	const loadedChat = useRef<Set<string>>(new Set());
	useEffect(() => {
		if (!currentId || loadedChat.current.has(currentId)) return;
		loadedChat.current.add(currentId);
		api
			.get(`/api/projects/${currentId}/chat`)
			.then((r) => {
				const list: ChatEntry[] = Array.isArray(r?.entries) ? r.entries : [];
				setEntriesByProject((m) => (m[currentId]?.length ? m : {...m, [currentId]: list}));
			})
			.catch(() => {
				loadedChat.current.delete(currentId);
			});
	}, [currentId]);

	// 启动后若配音引擎未就绪，自动在后台拉起（服务端通常已在启动，这里是兜底）
	const autoStarted = useRef(false);
	useEffect(() => {
		if (autoStarted.current || !health) return;
		if (health.voiceStudio?.ok) return;
		autoStarted.current = true;
		setVoiceStarting(true);
		api
			.startVoice()
			.then((r) => {
				if (r?.ok) loadHealth();
			})
			.catch(() => {})
			.finally(() => setVoiceStarting(false));
	}, [health, loadHealth]);

	const startVoice = async () => {
		setVoiceStarting(true);
		try {
			const r = await api.startVoice();
			if (r?.ok) {
				toast('配音引擎已就绪', 'ok');
			} else {
				toast(r?.error || '配音引擎启动失败', 'error');
			}
		} catch (e: any) {
			toast('启动失败：' + (e?.message ?? e), 'error');
		} finally {
			setVoiceStarting(false);
			loadHealth();
		}
	};

	const openCreate = () => {
		setNewName('');
		setCreateOpen(true);
	};
	useEffect(() => {
		if (createOpen) {
			const t = setTimeout(() => inputRef.current?.focus(), 30);
			return () => clearTimeout(t);
		}
	}, [createOpen]);

	const submitCreate = async () => {
		if (creating) return;
		const name = newName.trim() || '未命名工程';
		setCreating(true);
		try {
			const r = await api.post('/api/projects', {name});
			const proj: Project = {...r.project, imageCount: r.project.imageCount ?? 0, hasVideo: false};
			setProjects((p) => [proj, ...p.filter((x) => x.id !== proj.id)]);
			setCurrentId(proj.id);
			setEntriesByProject((m) => ({...m, [proj.id]: []}));
			setCreateOpen(false);
			setNewName('');
			setTab('assets');
			setRefreshKey((k) => k + 1);
			toast(`工程「${name}」已创建`, 'ok');
		} catch (e: any) {
			toast('创建失败：' + (e?.message ?? e), 'error');
		} finally {
			setCreating(false);
		}
	};

	const confirmDelete = async () => {
		if (!deleting) return;
		const target = deleting;
		setDeleting(null);
		try {
			await api.del(`/api/projects/${target.id}`);
			setProjects((p) => p.filter((x) => x.id !== target.id));
			setCurrentId((prev) => (prev === target.id ? null : prev));
			setRefreshKey((k) => k + 1);
			toast(`已删除工程「${target.name}」`, 'ok');
		} catch (e: any) {
			toast('删除失败：' + (e?.message ?? e), 'error');
		}
	};

	const selectProject = (p: Project) => {
		setCurrentId(p.id);
		setRefreshKey((k) => k + 1);
	};

	// 页签指示器跟随当前页签
	const measureTab = useCallback(() => {
		const el = tabsRef.current?.querySelector<HTMLButtonElement>('.tab.active');
		if (!el) return;
		setIndicator({x: el.offsetLeft, w: el.offsetWidth});
	}, []);
	useEffect(() => {
		const raf = requestAnimationFrame(measureTab);
		window.addEventListener('resize', measureTab);
		return () => {
			cancelAnimationFrame(raf);
			window.removeEventListener('resize', measureTab);
		};
	}, [measureTab, tab, currentId]);

	const refreshPreview = () => setRefreshKey((k) => k + 1);

	const voiceOk = !!health?.voiceStudio?.ok;
	const agentOk = !!health?.agent?.available;
	const busy = currentId ? !!busyByProject[currentId] : false;
	const setBusy = (b: boolean) => {
		if (!currentId) return;
		setBusyByProject((m) => ({...m, [currentId]: b}));
	};

	return (
		<div className="app">
			{/* ============ 极光背景 ============ */}
			<div className="aurora" aria-hidden>
				<span className="aurora-blob b1" />
				<span className="aurora-blob b2" />
				<span className="aurora-blob b3" />
				<span className="aurora-grid" />
			</div>

			{/* ============ 侧栏 ============ */}
			<aside className="sidebar">
				<div className="brand">
					<div className="brand-mark">
						<img src={appIcon} alt="漫动 Studio" draggable={false} />
					</div>
					<div>
						<div className="brand-title">漫动 Studio</div>
						<div className="brand-sub">AI 立绘动态漫工作台</div>
					</div>
				</div>

				<button className="new-project" onClick={openCreate}>
					<IconPlus size={15} strokeWidth={2.2} />
					新建工程
				</button>

				<div className="section-label">
					<span>我的工程</span>
					<span>{projects.length}</span>
				</div>

				<div className="project-list">
					{projects.map((p) => (
						<div
							key={p.id}
							className={`project-item${p.id === currentId ? ' active' : ''}`}
							onClick={() => selectProject(p)}
						>
							<div className="project-name">{p.name}</div>
							<div className="project-meta">
								<IconImage size={11} />
								{p.imageCount} 素材
								{p.hasVideo ? (
									<>
										<span style={{opacity: 0.4}}>·</span>
										<IconFilm size={11} />
										已成片
									</>
								) : null}
							</div>
							<button
								className="project-del"
								title="删除工程"
								onClick={(e) => {
									e.stopPropagation();
									setDeleting(p);
								}}
							>
								<IconTrash size={13} />
							</button>
						</div>
					))}
					{projects.length === 0 && (
						<div className="sidebar-empty">
							{initError ? (
								<>
									连接服务失败
									<br />
									<span style={{fontSize: 11}}>{initError}</span>
								</>
							) : (
								<>
									还没有工程
									<br />
									点上方「新建工程」开始
								</>
							)}
						</div>
					)}
				</div>

				<div className="sidebar-footer">
					<div className="status-row" title={health?.voiceStudio?.error || '内置配音引擎'}>
						<span
							className={`dot ${voiceOk ? 'ok' : voiceStarting ? 'warn' : 'err'}`}
						/>
						<span className="grow">
							配音引擎{voiceOk ? '已就绪' : voiceStarting ? '启动中…' : '未就绪'}
						</span>
						{!voiceOk && !voiceStarting && (
							<button className="link-btn" onClick={startVoice}>
								启动
							</button>
						)}
					</div>
					<div
						className="status-row"
						title={`${health?.agent?.bin || 'AI Agent'}\n${health?.agent?.baseUrl ? 'API：' + health.agent.baseUrl : ''}${
							health?.agent?.model ? ' · ' + health.agent.model : ''
						}`}
					>
						<span className={`dot ${agentOk ? 'ok' : 'err'}`} />
						<span className="grow">AI Agent {agentOk ? '在线' : '不可用'}</span>
					</div>
					<button className="settings-entry" onClick={() => setSettingsOpen(true)}>
						<IconSettings size={14} />
						<span>设置</span>
						<span className="settings-entry-sub">API · 配音 · 开源声明</span>
					</button>
				</div>
			</aside>

			{/* ============ 主区 ============ */}
			<main className="main">
				{!current ? (
					<div className="hero">
						<div className="hero-orb">
							<IconSparkles size={38} strokeWidth={1.6} />
						</div>
						<h1>开始你的第一部动态漫</h1>
						<p>
							上传背景图与透明底立绘，告诉 Agent 你想讲的故事，它会自动写台词、配音、编排镜头动画并渲染成片。
						</p>
						<button className="btn primary hero-cta" onClick={openCreate}>
							<IconPlus size={16} strokeWidth={2.2} />
							新建工程
						</button>
						<div className="hero-steps">
							<div className="hero-step">
								<span className="n">1</span>
								<b>新建工程</b>并上传素材
							</div>
							<div className="hero-step">
								<span className="n">2</span>
								<b>对话描述</b>想要的画面
							</div>
							<div className="hero-step">
								<span className="n">3</span>
								<b>实时预览</b>并渲染成片
							</div>
						</div>
					</div>
				) : (
					<>
						<header className="topbar">
							<div className="topbar-title">
								<div className="name">{current.name}</div>
								<div className="sub">
									{current.imageCount} 个素材 · {current.hasVideo ? '已有成片' : '未渲染'}
								</div>
							</div>
							<nav
								className="tabs"
								ref={tabsRef}
								style={
									{
										'--ind-x': `${indicator.x}px`,
										'--ind-w': `${indicator.w}px`,
									} as React.CSSProperties
								}
							>
								<span className="tabs-indicator" />
								{TABS.map((t) => (
									<button
										key={t.key}
										className={`tab${tab === t.key ? ' active' : ''}`}
										onClick={() => setTab(t.key)}
									>
										{t.icon}
										{t.label}
									</button>
								))}
							</nav>
							<div className="topbar-right">
								<button className="btn ghost sm" onClick={refreshPreview} title="重新编译并刷新预览">
									<IconRefresh size={14} />
									刷新预览
								</button>
							</div>
						</header>

						<div className="workspace">
							<section className="panel">
								{tab === 'chat' && (
									<Chat
										projectId={current.id}
										entries={entries}
										onEntriesChange={(updater) =>
											setEntriesByProject((m) => ({
												...m,
												[current.id]: updater(m[current.id] ?? []),
											}))
										}
										busy={busy}
										onBusyChange={setBusy}
										onDone={refreshPreview}
										onToast={toast}
									/>
								)}
								{tab === 'assets' && (
									<Assets
										projectId={current.id}
										refreshKey={refreshKey}
										onChanged={() => {
											refreshPreview();
											loadProjects();
										}}
										onToast={toast}
									/>
								)}
								{tab === 'voice' && (
									<VoicePanel
										projectId={current.id}
										refreshKey={refreshKey}
										voiceOk={voiceOk}
										voiceStarting={voiceStarting}
										onStartVoice={startVoice}
										onChanged={() => {
											refreshPreview();
											loadProjects();
										}}
										onToast={toast}
									/>
								)}
								{tab === 'code' && (
									<CodePanel
										projectId={current.id}
										onRefreshPreview={refreshPreview}
										onChanged={refreshPreview}
										onToast={toast}
									/>
								)}
							</section>

							<aside className="preview-pane">
								<div className="pane-head">
									<IconFilm size={14} />
									实时预览
									<span className="spacer" />
									<button className="btn ghost sm" onClick={refreshPreview} title="刷新预览">
										<IconRefresh size={13} />
									</button>
								</div>
								<div className="preview-stage">
									<div className="preview-frame">
										<Preview projectId={current.id} refreshKey={refreshKey} />
									</div>
								</div>
								<div className="preview-note">
									预览由工程里的 <code>src/Main.tsx</code> 实时编译生成，改完代码保存即可刷新。
								</div>
							</aside>
						</div>
					</>
				)}
			</main>

			{/* ============ 新建工程弹窗 ============ */}
			{createOpen && (
				<div
					className="modal-mask"
					onMouseDown={(e) => {
						if (e.target === e.currentTarget && !creating) setCreateOpen(false);
					}}
				>
					<div className="modal">
						<h3>新建工程</h3>
						<p className="hint">给这个动态漫起个名字，之后可以随时修改。</p>
						<input
							ref={inputRef}
							className="input"
							value={newName}
							placeholder="例如：雨夜重逢"
							maxLength={60}
							onChange={(e) => setNewName(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === 'Enter') {
									e.preventDefault();
									submitCreate();
								} else if (e.key === 'Escape') {
									setCreateOpen(false);
								}
							}}
						/>
						<div className="modal-actions">
							<button className="btn ghost" onClick={() => setCreateOpen(false)} disabled={creating}>
								取消
							</button>
							<button className="btn primary" onClick={submitCreate} disabled={creating}>
								{creating ? '创建中…' : '创建工程'}
							</button>
						</div>
					</div>
				</div>
			)}

			{/* ============ 删除确认 ============ */}
			{deleting && (
				<div
					className="modal-mask"
					onMouseDown={(e) => {
						if (e.target === e.currentTarget) setDeleting(null);
					}}
				>
					<div className="modal">
						<h3 style={{display: 'flex', alignItems: 'center', gap: 8}}>
							<IconAlert size={18} style={{color: 'var(--err)'}} />
							删除工程
						</h3>
						<p className="hint">
							确定删除「{deleting.name}」吗？工程内的素材、配音和成片会一并删除，无法恢复。
						</p>
						<div className="modal-actions">
							<button className="btn ghost" onClick={() => setDeleting(null)}>
								取消
							</button>
							<button
								className="btn"
								style={{background: 'rgba(255,95,109,.18)', borderColor: 'rgba(255,95,109,.5)', color: '#ff8b95'}}
								onClick={confirmDelete}
							>
								删除
							</button>
						</div>
					</div>
				</div>
			)}

			{/* ============ 设置弹窗 ============ */}
			<SettingsModal
				open={settingsOpen}
				onClose={() => setSettingsOpen(false)}
				onToast={toast}
				onSaved={() => {
					loadHealth();
				}}
			/>

			{/* ============ 全局提示 ============ */}
			<div className="toasts">
				{toasts.map((t) => (
					<div key={t.id} className={`toast ${t.kind}`}>
						{t.text}
					</div>
				))}
			</div>
		</div>
	);
};

export default App;
