// 设置弹窗：AI Agent 的模型与 API、配音引擎（VoiceStudio）设置、开源软件声明
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {api} from '../api';
import {APP_INFO, DISCLAIMER, THIRD_PARTY_GROUPS} from '../notices';
import {
	IconAlert,
	IconCheck,
	IconInfo,
	IconKey,
	IconLoader,
	IconRefresh,
	IconSettings,
	IconShield,
	IconSparkles,
	IconX,
} from './Icons';

type Tab = 'agent' | 'voice' | 'notice';

interface AgentForm {
	mode: 'inherit' | 'custom';
	provider: string;
	baseUrl: string;
	model: string;
	wireApi: string;
	reasoningEffort: string;
	codexBin: string;
	apiKey: string;
}

interface VoiceForm {
	url: string;
	apiKey: string;
	autoStart: boolean;
	runtimePath: string;
	exePath: string;
	hfEndpoint: string;
	cloudMode: 'auto' | 'cloud' | 'local';
	cloudBaseUrl: string;
	cloudApiKey: string;
	cloudModel: string;
	cloudVoice: string;
}

interface NativeForm {
	profile: string;
	device: string;
	mirrorMode: string;
	mirrorUrl: string;
	hfToken: string;
	historyRetention: string;
}

interface SettingsModalProps {
	open: boolean;
	onClose: () => void;
	onToast?: (text: string, kind?: 'info' | 'ok' | 'error') => void;
	/** 设置保存后通知主界面刷新健康状态 */
	onSaved?: () => void;
}

const PRESETS: {id: string; label: string; baseUrl: string; wireApi: string; model: string; hint: string}[] = [
	{
		id: 'deepseek',
		label: 'DeepSeek',
		baseUrl: 'https://api.deepseek.com',
		wireApi: 'responses',
		model: 'deepseek-flash',
		hint: 'deepseek-flash（快）/ deepseek-v4-pro（强）',
	},
	{
		id: 'openai',
		label: 'OpenAI',
		baseUrl: 'https://api.openai.com/v1',
		wireApi: 'responses',
		model: '',
		hint: '填写你有权限的模型名，例如 gpt-5-codex',
	},
	{
		id: 'custom',
		label: '自定义 / 中转',
		baseUrl: '',
		wireApi: 'responses',
		model: '',
		hint: '任意 OpenAI 兼容接口，填它的 Base URL',
	},
];

const EFFORTS = [
	{id: 'low', label: 'low · 快'},
	{id: 'high', label: 'high · 默认'},
	{id: 'max', label: 'max · 最强（慢）'},
];

const PROFILES = [
	{id: 'fast', label: 'fast · 最快'},
	{id: 'balanced', label: 'balanced · 均衡（默认）'},
	{id: 'quality', label: 'quality · 高质量'},
	{id: 'max', label: 'max · 最佳质量（最慢）'},
];

const MIRROR_PRESETS = [
	{label: 'Hugging Face 官方', url: ''},
	{label: 'hf-mirror.com（国内镜像）', url: 'https://hf-mirror.com'},
];

export const SettingsModal: React.FC<SettingsModalProps> = ({open, onClose, onToast, onSaved}) => {
	const [tab, setTab] = useState<Tab>('agent');
	const [loading, setLoading] = useState(false);
	const [loadError, setLoadError] = useState('');
	const [data, setData] = useState<any>(null);
	const [health, setHealth] = useState<any>(null);

	const [agent, setAgent] = useState<AgentForm>({
		mode: 'inherit',
		provider: 'deepseek',
		baseUrl: '',
		model: '',
		wireApi: 'responses',
		reasoningEffort: 'high',
		codexBin: '',
		apiKey: '',
	});
	const [showAgentKey, setShowAgentKey] = useState(false);
	const [savingAgent, setSavingAgent] = useState(false);
	const [testing, setTesting] = useState(false);
	const [testResult, setTestResult] = useState<{ok: boolean; message: string; models?: string[]} | null>(null);

	const [voice, setVoice] = useState<VoiceForm>({
		url: '',
		apiKey: '',
		autoStart: true,
		runtimePath: '',
		exePath: '',
		hfEndpoint: 'https://hf-mirror.com',
		cloudMode: 'auto',
		cloudBaseUrl: 'https://api.siliconflow.cn/v1',
		cloudApiKey: '',
		cloudModel: 'FunAudioLLM/CosyVoice2-0.5B',
		cloudVoice: 'FunAudioLLM/CosyVoice2-0.5B:alex',
	});
	const [showVoiceKey, setShowVoiceKey] = useState(false);
	const [savingVoice, setSavingVoice] = useState(false);
	const [showCloudKey, setShowCloudKey] = useState(false);
	const [testingCloud, setTestingCloud] = useState(false);
	const [cloudTestResult, setCloudTestResult] = useState<{ok: boolean; message: string} | null>(null);

	const [native, setNative] = useState<any>(null);
	const [nativeForm, setNativeForm] = useState<NativeForm>({
		profile: 'balanced',
		device: 'auto',
		mirrorMode: 'manual',
		mirrorUrl: '',
		hfToken: '',
		historyRetention: '200',
	});
	const [nativeLoading, setNativeLoading] = useState(false);
	const [nativeSaving, setNativeSaving] = useState(false);
	const [nativeError, setNativeError] = useState('');
	const [restarting, setRestarting] = useState(false);

	// 配音运行环境独立化
	const [runtime, setRuntime] = useState<any>(null);
	const [runtimeJob, setRuntimeJob] = useState<any>(null);
	const [runtimeBusy, setRuntimeBusy] = useState(false);
	// 内置配音运行时（随包分发，首启部署）
	const [bundle, setBundle] = useState<any>(null);
	const [bundleJob, setBundleJob] = useState<any>(null);
	const [bundleBusy, setBundleBusy] = useState(false);
	const aliveRef = useRef(true);

	const loadRuntime = useCallback(async () => {
		try {
			const r = await api.get('/api/voice/runtime');
			if (r?.runtime) setRuntime(r.runtime);
			if (r?.job) setRuntimeJob(r.job);
		} catch {
			/* ignore */
		}
		try {
			const b = await api.get('/api/voice/bundle');
			if (b?.bundle) setBundle(b.bundle);
			if (b?.job) setBundleJob(b.job);
		} catch {
			/* ignore */
		}
	}, []);

	const applyAgentData = (d: any) => {
		const a = d.agent ?? {};
		setAgent({
			mode: a.mode === 'custom' ? 'custom' : 'inherit',
			provider: a.provider || 'deepseek',
			baseUrl: a.baseUrl || '',
			model: a.model || '',
			wireApi: a.wireApi || 'responses',
			reasoningEffort: a.reasoningEffort || 'high',
			codexBin: a.codexBin || '',
			apiKey: '',
		});
	};

	const applyVoiceData = (d: any) => {
		const v = d.voice ?? {};
		const c = v.cloud ?? {};
		setVoice({
			url: v.url || 'http://127.0.0.1:3900',
			apiKey: '',
			autoStart: v.autoStart !== false,
			runtimePath: v.runtimePath || '',
			exePath: v.exePath || '',
			hfEndpoint: v.hfEndpoint || 'https://hf-mirror.com',
			cloudMode: ['auto', 'cloud', 'local'].includes(c.mode) ? c.mode : 'auto',
			cloudBaseUrl: c.baseUrl || 'https://api.siliconflow.cn/v1',
			cloudApiKey: '',
			cloudModel: c.model || 'FunAudioLLM/CosyVoice2-0.5B',
			cloudVoice: c.voice || 'FunAudioLLM/CosyVoice2-0.5B:alex',
		});
	};

	const loadNative = useCallback(async () => {
		setNativeLoading(true);
		setNativeError('');
		try {
			const r = await api.get('/api/voice/settings');
			if (!r?.ok) {
				setNative(null);
				setNativeError(r?.error || '配音引擎未就绪，启动后这里会显示 VoiceStudio 的详细设置');
				return;
			}
			setNative(r);
			const mirror = r.mirror ?? {};
			const effectiveUrl = mirror.configured || mirror.effective || '';
			setNativeForm({
				profile: r.profile?.global || 'balanced',
				device: r.device?.value || 'auto',
				mirrorMode: mirror.mode === 'auto' ? 'auto' : 'manual',
				mirrorUrl: mirror.configured || '',
				hfToken: '',
				historyRetention: String(r.history?.cap ?? 200),
			});
			if (effectiveUrl && effectiveUrl !== 'https://hf-mirror.com' && effectiveUrl !== 'https://huggingface.co') {
				setNativeForm((f) => ({...f, mirrorUrl: effectiveUrl}));
			}
		} catch (e: any) {
			setNative(null);
			setNativeError(String(e?.message ?? e));
		} finally {
			setNativeLoading(false);
		}
	}, []);

	const load = useCallback(async () => {
		setLoading(true);
		setLoadError('');
		setTestResult(null);
		try {
			const d = await api.get('/api/settings');
			setData(d);
			applyAgentData(d);
			applyVoiceData(d);
		} catch (e: any) {
			setLoadError(String(e?.message ?? e));
		} finally {
			setLoading(false);
		}
		try {
			const h = await api.health();
			setHealth(h);
		} catch {
			setHealth(null);
		}
		loadNative();
		loadRuntime();
	}, [loadNative, loadRuntime]);

	useEffect(() => {
		aliveRef.current = true;
		return () => {
			aliveRef.current = false;
		};
	}, []);

	useEffect(() => {
		if (open) {
			setTab('agent');
			load();
		}
	}, [open, load]);

	useEffect(() => {
		if (!open) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') onClose();
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	}, [open, onClose]);

	if (!open) return null;

	const effective = data?.effective ?? {};
	const codex = data?.codex ?? {};
	const agentHasKey = !!data?.agent?.hasApiKey;
	const voiceHasKey = !!data?.voice?.hasApiKey;
	const cloudHasKey = !!data?.voice?.cloud?.hasApiKey;

	// —— Agent 操作 ——
	const pickPreset = (id: string) => {
		const p = PRESETS.find((x) => x.id === id);
		if (!p) return;
		setAgent((a) => ({
			...a,
			mode: 'custom',
			provider: id,
			baseUrl: p.baseUrl || a.baseUrl,
			wireApi: p.wireApi,
			model: p.model || (id === 'custom' ? a.model : ''),
		}));
	};

	const saveAgent = async () => {
		if (savingAgent) return;
		if (agent.mode === 'custom') {
			if (!agent.baseUrl.trim()) {
				onToast?.('请填写 Base URL', 'error');
				return;
			}
			if (!agent.model.trim()) {
				onToast?.('请填写模型名', 'error');
				return;
			}
		}
		setSavingAgent(true);
		try {
			const body: any = {
				agent: {
					mode: agent.mode,
					provider: agent.provider,
					baseUrl: agent.baseUrl.trim(),
					model: agent.model.trim(),
					wireApi: agent.wireApi,
					reasoningEffort: agent.reasoningEffort,
					codexBin: agent.codexBin.trim(),
				},
			};
			if (agent.apiKey.trim()) body.agent.apiKey = agent.apiKey.trim();
			const d = await api.put('/api/settings', body);
			setData(d);
			applyAgentData(d);
			onToast?.(agent.mode === 'custom' ? '已保存，Agent 将使用自定义 API' : '已保存，Agent 沿用本机 Codex 配置', 'ok');
			onSaved?.();
		} catch (e: any) {
			onToast?.('保存失败：' + (e?.message ?? e), 'error');
		} finally {
			setSavingAgent(false);
		}
	};

	const clearAgentKey = async () => {
		try {
			const d = await api.put('/api/settings', {agent: {clearApiKey: true}});
			setData(d);
			onToast?.('已清除保存的 API Key', 'ok');
		} catch (e: any) {
			onToast?.('操作失败：' + (e?.message ?? e), 'error');
		}
	};

	const testConnection = async () => {
		if (testing) return;
		setTesting(true);
		setTestResult(null);
		try {
			const r = await api.post('/api/settings/agent/test', {
				baseUrl: agent.baseUrl.trim(),
				apiKey: agent.apiKey.trim(),
			});
			setTestResult(r);
		} catch (e: any) {
			setTestResult({ok: false, message: String(e?.message ?? e)});
		} finally {
			setTesting(false);
		}
	};

	// —— 配音引擎操作 ——
	const saveVoice = async () => {
		if (savingVoice) return;
		setSavingVoice(true);
		try {
			const cloud: any = {
				mode: voice.cloudMode,
				baseUrl: voice.cloudBaseUrl.trim(),
				model: voice.cloudModel.trim(),
				voice: voice.cloudVoice.trim(),
			};
			if (voice.cloudApiKey.trim()) cloud.apiKey = voice.cloudApiKey.trim();
			const body: any = {
				voice: {
					url: voice.url.trim(),
					autoStart: voice.autoStart,
					runtimePath: voice.runtimePath.trim(),
					exePath: voice.exePath.trim(),
					hfEndpoint: voice.hfEndpoint.trim(),
					cloud,
				},
			};
			if (voice.apiKey.trim()) body.voice.apiKey = voice.apiKey.trim();
			const d = await api.put('/api/settings', body);
			setData(d);
			applyVoiceData(d);
			setCloudTestResult(null);
			onToast?.('配音设置已保存', 'ok');
			onSaved?.();
			loadNative();
		} catch (e: any) {
			onToast?.('保存失败：' + (e?.message ?? e), 'error');
		} finally {
			setSavingVoice(false);
		}
	};

	const testCloudTts = async () => {
		if (testingCloud) return;
		setTestingCloud(true);
		setCloudTestResult(null);
		try {
			const r = await api.post('/api/voice/cloud-test', {
				baseUrl: voice.cloudBaseUrl.trim(),
				apiKey: voice.cloudApiKey.trim() || undefined,
				model: voice.cloudModel.trim(),
				voice: voice.cloudVoice.trim(),
			});
			setCloudTestResult({ok: !!r?.ok, message: r?.message || (r?.ok ? '连接成功' : '连接失败')});
		} catch (e: any) {
			setCloudTestResult({ok: false, message: String(e?.message ?? e)});
		} finally {
			setTestingCloud(false);
		}
	};

	const clearCloudKey = async () => {
		try {
			const d = await api.put('/api/settings', {voice: {cloud: {clearApiKey: true}}});
			setData(d);
			onToast?.('已清除云端配音 API Key', 'ok');
		} catch (e: any) {
			onToast?.('操作失败：' + (e?.message ?? e), 'error');
		}
	};

	const clearVoiceKey = async () => {
		try {
			const d = await api.put('/api/settings', {voice: {clearApiKey: true}});
			setData(d);
			onToast?.('已清除配音引擎 API Key', 'ok');
		} catch (e: any) {
			onToast?.('操作失败：' + (e?.message ?? e), 'error');
		}
	};

	const saveNative = async () => {
		if (nativeSaving) return;
		setNativeSaving(true);
		try {
			const body: any = {
				profile: nativeForm.profile,
				device: nativeForm.device,
				mirror: {mode: nativeForm.mirrorMode, url: nativeForm.mirrorMode === 'auto' ? '' : nativeForm.mirrorUrl.trim()},
			};
			if (nativeForm.historyRetention !== '') body.historyRetention = Number(nativeForm.historyRetention);
			if (nativeForm.hfToken.trim()) body.hfToken = nativeForm.hfToken.trim();
			const r = await api.put('/api/voice/settings', body);
			if (r?.ok === false) throw new Error(r.error || '保存失败');
			onToast?.('VoiceStudio 设置已保存', 'ok');
			await loadNative();
			onSaved?.();
		} catch (e: any) {
			onToast?.('保存失败：' + (e?.message ?? e), 'error');
		} finally {
			setNativeSaving(false);
		}
	};

	const clearHfToken = async () => {
		try {
			await api.put('/api/voice/settings', {clearHfToken: true});
			onToast?.('已清除 HuggingFace Token', 'ok');
			loadNative();
		} catch (e: any) {
			onToast?.('操作失败：' + (e?.message ?? e), 'error');
		}
	};

	const restartVoice = async () => {
		if (restarting) return;
		setRestarting(true);
		try {
			const r = await api.post('/api/voice/restart', {});
			if (r?.ok) onToast?.('配音引擎已重启并就绪', 'ok');
			else onToast?.(r?.error || '配音引擎重启失败', 'error');
			onSaved?.();
			await loadNative();
		} catch (e: any) {
			onToast?.('重启失败：' + (e?.message ?? e), 'error');
		} finally {
			setRestarting(false);
		}
	};

	// —— 配音运行环境独立化 ——
	const fmtBytes = (n: number) => {
		if (!n) return '0 MB';
		if (n >= 1073741824) return `${(n / 1073741824).toFixed(1)} GB`;
		return `${Math.round(n / 1048576)} MB`;
	};

	const startIndependent = async () => {
		if (runtimeBusy) return;
		setRuntimeBusy(true);
		try {
			const r = await api.post('/api/voice/runtime/independent', {});
			if (r?.runtime) setRuntime(r.runtime);
			if (r?.job) setRuntimeJob(r.job);
			if (r?.already) {
				onToast?.('配音运行环境已经是独立副本', 'ok');
				setRuntimeBusy(false);
				return;
			}
			onToast?.('开始复制配音运行环境，请保持软件开着…', 'info');
			// 轮询复制进度
			for (let i = 0; i < 7200; i++) {
				await new Promise((res) => setTimeout(res, 1000));
				if (!aliveRef.current) return;
				const st = await api.get('/api/voice/runtime/independent/status');
				setRuntimeJob(st.job);
				if (st.runtime) setRuntime(st.runtime);
				if (st.job?.status === 'copying') continue;
				if (st.job?.status === 'done') {
					onToast?.('运行环境已独立，现在卸载 VoiceStudio 也不影响配音了', 'ok');
					onSaved?.();
					await loadRuntime();
					await loadNative();
					// 引擎在后台自动重启，稍等再刷新健康状态
					setTimeout(() => {
						api.health().then(setHealth).catch(() => {});
					}, 8000);
				} else if (st.job?.status === 'error') {
					onToast?.(st.job.error || '复制失败', 'error');
				}
				break;
			}
		} catch (e: any) {
			onToast?.(String(e?.message ?? e), 'error');
		} finally {
			setRuntimeBusy(false);
		}
	};

	// 部署随包内置的配音运行时（开箱即用，无需安装 VoiceStudio）
	const startBundleDeploy = async () => {
		if (bundleBusy) return;
		setBundleBusy(true);
		try {
			const r = await api.post('/api/voice/bundle/deploy', {});
			if (r?.job) setBundleJob(r.job);
			if (r?.bundle) setBundle(r.bundle);
			if (r?.job?.status === 'done') {
				onToast?.('内置配音引擎已就绪', 'ok');
				setBundleBusy(false);
				return;
			}
			onToast?.('正在部署内置配音引擎，请保持软件开着…', 'info');
			for (let i = 0; i < 7200; i++) {
				await new Promise((res) => setTimeout(res, 1000));
				if (!aliveRef.current) return;
				const st = await api.get('/api/voice/bundle');
				setBundleJob(st.job);
				if (st.bundle) setBundle(st.bundle);
				if (st.job?.status === 'extracting' || st.job?.status === 'patching') continue;
				if (st.job?.status === 'done') {
					onToast?.('内置配音引擎部署完成，正在启动…', 'ok');
					onSaved?.();
					await loadRuntime();
					setTimeout(() => {
						api.health().then(setHealth).catch(() => {});
					}, 12000);
				} else if (st.job?.status === 'error') {
					onToast?.(st.job.error || '部署失败', 'error');
				}
				break;
			}
		} catch (e: any) {
			onToast?.(String(e?.message ?? e), 'error');
		} finally {
			setBundleBusy(false);
		}
	};

	const voiceOnline = !!health?.voiceStudio?.ok;
	const hfTokenSet = !!native?.token?.sources?.some((s: any) => s?.set);
	const hfTokenSource = (native?.token?.sources ?? []).find((s: any) => s?.set);

	return (
		<div
			className="modal-mask"
			onMouseDown={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
		>
			<div className="settings-modal">
				<aside className="settings-nav">
					<div className="settings-nav-title">
						<IconSettings size={16} />
						设置
					</div>
					<button className={`settings-nav-item${tab === 'agent' ? ' active' : ''}`} onClick={() => setTab('agent')}>
						<IconSparkles size={14} />
						<div>
							<b>AI Agent</b>
							<span>模型与 API</span>
						</div>
					</button>
					<button className={`settings-nav-item${tab === 'voice' ? ' active' : ''}`} onClick={() => setTab('voice')}>
						<IconKey size={14} />
						<div>
							<b>配音引擎</b>
							<span>VoiceStudio 设置</span>
						</div>
					</button>
					<button className={`settings-nav-item${tab === 'notice' ? ' active' : ''}`} onClick={() => setTab('notice')}>
						<IconInfo size={14} />
						<div>
							<b>开源声明</b>
							<span>第三方组件与许可</span>
						</div>
					</button>
					<div className="settings-nav-foot">
						<div>漫动 Studio v{data?.version ?? health?.version ?? '—'}</div>
						<div className="path" title={data?.dataDir || ''}>
							{data?.dataDir || ''}
						</div>
					</div>
				</aside>

				<section className="settings-pane">
					<button className="settings-close" onClick={onClose} title="关闭">
						<IconX size={16} />
					</button>

					{loading && !data ? (
						<div className="settings-loading">正在读取设置…</div>
					) : loadError && !data ? (
						<div className="settings-loading">
							<IconAlert size={16} style={{color: 'var(--err)'}} /> 读取设置失败：{loadError}
						</div>
					) : tab === 'agent' ? (
						<div className="settings-body">
							<h2>AI Agent · 模型与 API</h2>
							<p className="settings-desc">
								漫动 Studio 通过本机的 Codex CLI 驱动 Agent（看素材、写代码、配音、渲染）。
								你可以沿用本机 <code>~/.codex</code> 里已经配好的 API，也可以在这里给漫动 Studio 单独指定一个 API。
							</p>

							<div className="set-radio-cards">
								<label className={`set-radio-card${agent.mode === 'inherit' ? ' active' : ''}`}>
									<input
										type="radio"
										name="agent-mode"
										checked={agent.mode === 'inherit'}
										onChange={() => setAgent((a) => ({...a, mode: 'inherit'}))}
									/>
									<div>
										<b>沿用本机 Codex 配置</b>
										<span>
											{codex.exists
												? `当前：${codex.model || '默认模型'} · ${codex.baseUrl || '未配置地址'}`
												: '没有找到 ~/.codex/config.toml，将使用下方自定义 API'}
										</span>
									</div>
								</label>
								<label className={`set-radio-card${agent.mode === 'custom' ? ' active' : ''}`}>
									<input
										type="radio"
										name="agent-mode"
										checked={agent.mode === 'custom'}
										onChange={() => setAgent((a) => ({...a, mode: 'custom'}))}
									/>
									<div>
										<b>使用自定义 API</b>
										<span>只对漫动 Studio 生效，不改动你的 ~/.codex</span>
									</div>
								</label>
							</div>

							{agent.mode === 'inherit' && (
								<div className="set-current">
									<div className="set-current-title">当前生效的配置</div>
									<div className="set-kv">
										<span>模型</span>
										<b>{effective.model || '—'}</b>
										<span>接口地址</span>
										<b>{effective.baseUrl || '—'}</b>
										<span>API Key</span>
										<b>{effective.hasApiKey ? effective.apiKeyMasked : '未配置'}</b>
										<span>配置文件</span>
										<b className="mono">{codex.path || '—'}</b>
									</div>
								</div>
							)}

							<div className={`set-section${agent.mode === 'inherit' ? ' dim' : ''}`}>
								<div className="set-presets">
									{PRESETS.map((p) => (
										<button
											key={p.id}
											className={`set-preset${agent.provider === p.id ? ' active' : ''}`}
											onClick={() => pickPreset(p.id)}
											title={p.hint}
										>
											{p.label}
										</button>
									))}
								</div>

								<div className="set-grid">
									<label className="set-field">
										<span>Base URL</span>
										<input
											className="input"
											value={agent.baseUrl}
											placeholder="https://api.deepseek.com"
											onChange={(e) => setAgent((a) => ({...a, mode: 'custom', baseUrl: e.target.value}))}
										/>
									</label>
									<label className="set-field">
										<span>模型</span>
										<input
											className="input"
											value={agent.model}
											placeholder="例如 deepseek-flash"
											list="md-model-suggestions"
											onChange={(e) => setAgent((a) => ({...a, mode: 'custom', model: e.target.value}))}
										/>
										<datalist id="md-model-suggestions">
											{(testResult?.models ?? []).map((m) => (
												<option key={m} value={m} />
											))}
										</datalist>
									</label>
									<label className="set-field span-2">
										<span>API Key</span>
										<div className="set-key-row">
											<input
												className="input"
												type={showAgentKey ? 'text' : 'password'}
												value={agent.apiKey}
												placeholder={agentHasKey ? `已保存 ${data?.agent?.apiKeyMasked}，留空则不修改` : 'sk-…'}
												autoComplete="off"
												spellCheck={false}
												onChange={(e) => setAgent((a) => ({...a, mode: 'custom', apiKey: e.target.value}))}
											/>
											<button className="btn ghost sm" onClick={() => setShowAgentKey((v) => !v)} type="button">
												{showAgentKey ? '隐藏' : '显示'}
											</button>
											{agentHasKey && (
												<button className="btn ghost sm" onClick={clearAgentKey} type="button">
													清除
												</button>
											)}
										</div>
									</label>
									<label className="set-field">
										<span>推理强度</span>
										<select
											className="input"
											value={agent.reasoningEffort}
											onChange={(e) => setAgent((a) => ({...a, mode: 'custom', reasoningEffort: e.target.value}))}
										>
											{EFFORTS.map((x) => (
												<option key={x.id} value={x.id}>
													{x.label}
												</option>
											))}
										</select>
									</label>
									<label className="set-field">
										<span>接口协议</span>
										<select
											className="input"
											value={agent.wireApi}
											onChange={(e) => setAgent((a) => ({...a, mode: 'custom', wireApi: e.target.value}))}
										>
											<option value="responses">Responses（/responses）</option>
											<option value="chat">Chat Completions（/chat/completions）</option>
										</select>
									</label>
								</div>

								{testResult && (
									<div className={`set-result ${testResult.ok ? 'ok' : 'fail'}`}>
										{testResult.ok ? <IconCheck size={14} /> : <IconAlert size={14} />}
										<div>
											<div>{testResult.message}</div>
											{testResult.ok && (testResult.models?.length ?? 0) > 0 && (
												<div className="set-models">
													{testResult.models!.map((m) => (
														<button key={m} className="set-model-chip" onClick={() => setAgent((a) => ({...a, mode: 'custom', model: m}))}>
															{m}
														</button>
													))}
												</div>
											)}
										</div>
									</div>
								)}

								<div className="set-actions">
									<button className="btn ghost" onClick={testConnection} disabled={testing || !agent.baseUrl.trim()}>
										{testing ? '测试中…' : '测试连接'}
									</button>
									<span style={{flex: 1}} />
									<button className="btn primary" onClick={saveAgent} disabled={savingAgent}>
										{savingAgent ? '保存中…' : '保存设置'}
									</button>
								</div>
							</div>

							<div className="set-note">
								<IconInfo size={13} />
								<span>
									Agent 实际调用的是本机的 <code>codex</code> 命令，密钥只保存在本机{' '}
									<code>settings.json</code> 里，不会上传到任何服务器。
								</span>
							</div>
						</div>
					) : tab === 'voice' ? (
						<div className="settings-body">
							<h2>配音引擎 · VoiceStudio</h2>
							<p className="settings-desc">
								配音由开源软件 VoiceStudio 提供，它已作为内置引擎随漫动 Studio 自动启动（无窗口），无需单独打开。
								这里可以调整引擎连接、以及 VoiceStudio 原版设置里的性能、设备和模型下载选项。
							</p>

							<div className={`set-status ${voiceOnline ? 'ok' : 'off'}`}>
								<span className={`dot ${voiceOnline ? 'ok' : 'err'}`} />
								<div>
									<b>{voiceOnline ? '配音引擎在线' : '配音引擎未就绪'}</b>
									<span>
										{voiceOnline
											? `${health?.voiceStudio?.version ? 'VoiceStudio ' + health.voiceStudio.version + ' · ' : ''}${
													health?.voiceStudio?.device ? health.voiceStudio.device : ''
												} · ${health?.voiceStudio?.url ?? voice.url}`
											: health?.voiceStudio?.error || '请到配音页点击「启动配音引擎」'}
									</span>
								</div>
								<button className="btn ghost sm" onClick={restartVoice} disabled={restarting}>
									<IconRefresh size={13} />
									{restarting ? '重启中…' : '重启引擎'}
								</button>
							</div>

							<h3 className="set-h3">配音运行环境</h3>
							<div className="set-current">
								<div className="set-current-title">是否依赖 VoiceStudio</div>
								<div className="set-kv">
									<span>当前运行目录</span>
									<b className="mono">{runtime?.activeProject || '未找到'}</b>
									<span>独立状态</span>
									<b style={{color: runtime?.own?.exists ? 'var(--ok)' : undefined}}>
										{runtime?.own?.exists
											? '已独立 · 不依赖 VoiceStudio'
											: runtime?.external?.exists
												? '使用 VoiceStudio 的运行环境'
												: '未检测到运行环境'}
									</b>
								</div>
							</div>
							<p className="settings-desc" style={{marginTop: 10}}>
								{runtime?.own?.exists
									? '配音引擎运行在漫动 Studio 自己的数据目录里，卸载或删除 VoiceStudio 都不会影响配音。'
									: '配音引擎目前复用 VoiceStudio 的 Python 运行环境。只卸载 VoiceStudio 桌面程序通常不影响它，但如果清理了 %APPDATA%\\VoiceStudio 目录，配音会失效。点下面按钮可把整个运行环境复制到漫动自己的数据目录（只读复制，不会改动 VoiceStudio），复制完成后即可放心卸载 VoiceStudio。'}
							</p>
							{!runtime?.own?.exists && runtime?.external?.exists && (
								<>
									<div className="set-actions" style={{marginTop: 8}}>
										<span style={{fontSize: 11.5, color: 'var(--text-3)'}}>
											{runtime?.externalBytes ? `需要约 ${fmtBytes(runtime.externalBytes)} 磁盘空间` : ''}
										</span>
										<span style={{flex: 1}} />
										<button
											className="btn primary"
											onClick={startIndependent}
											disabled={runtimeBusy || runtimeJob?.status === 'copying'}
										>
											{runtimeBusy || runtimeJob?.status === 'copying' ? (
												<IconLoader size={14} />
											) : (
												<IconShield size={14} />
											)}
											{runtimeBusy || runtimeJob?.status === 'copying'
												? `复制中 ${runtimeJob?.pct ?? 0}%`
												: '复制到漫动目录（独立运行）'}
										</button>
									</div>
									{runtimeJob?.status === 'copying' && (
										<>
											<div className="progress" style={{marginTop: 10}}>
												<div style={{width: `${runtimeJob.pct ?? 0}%`}} />
											</div>
											<div className="set-hint-line">
												{runtimeJob.message}
												{runtimeJob.totalBytes
													? ` · ${fmtBytes(runtimeJob.copiedBytes ?? 0)} / ${fmtBytes(runtimeJob.totalBytes)}`
													: ''}
											</div>
										</>
									)}
									{runtimeJob?.status === 'error' && (
										<div className="set-hint-line" style={{color: '#ff9aa3'}}>
											{runtimeJob.error || '复制失败'}
										</div>
									)}
								</>
							)}

							{bundle?.available && !runtime?.own?.exists && (
								<div className="set-current" style={{marginTop: 10}}>
									<div className="set-current-title">随包内置配音引擎</div>
									<div className="set-kv">
										<span>内置运行时</span>
										<b style={{color: 'var(--ok)'}}>已随软件安装</b>
										<span>部署状态</span>
										<b style={{color: bundle?.deployed ? 'var(--ok)' : undefined}}>
											{bundle?.deployed ? '已部署 · 配音引擎就绪' : '未部署'}
										</b>
									</div>
									{!bundle?.deployed && (
										<>
											<p className="settings-desc" style={{marginTop: 8}}>
												无需安装 VoiceStudio，一键把随软件内置的配音运行时部署到漫动数据目录（首次约需几分钟，占用约 4GB 磁盘空间）。配音模型在首次配音时自动从镜像源下载（约 2.4GB）。
											</p>
											<div className="set-actions" style={{marginTop: 8}}>
												<span style={{flex: 1}} />
												<button
													className="btn primary"
													onClick={startBundleDeploy}
													disabled={bundleBusy || bundleJob?.status === 'extracting' || bundleJob?.status === 'patching'}
												>
													{bundleBusy || bundleJob?.status === 'extracting' || bundleJob?.status === 'patching' ? (
														<IconLoader size={14} />
													) : (
														<IconShield size={14} />
													)}
													{bundleJob?.status === 'extracting' || bundleJob?.status === 'patching'
														? `部署中 ${bundleJob?.pct ?? 0}%`
														: '部署内置配音引擎'}
												</button>
											</div>
											{(bundleJob?.status === 'extracting' || bundleJob?.status === 'patching') && (
												<>
													<div className="progress" style={{marginTop: 10}}>
														<div style={{width: `${bundleJob.pct ?? 0}%`}} />
													</div>
													<div className="set-hint-line">
														{bundleJob.message}
														{bundleJob.totalBytes
															? ` · ${fmtBytes(bundleJob.copiedBytes ?? 0)} / ${fmtBytes(bundleJob.totalBytes)}`
															: ''}
													</div>
												</>
											)}
											{bundleJob?.status === 'error' && (
												<div className="set-hint-line" style={{color: '#ff9aa3'}}>
													{bundleJob.error || '部署失败'}
												</div>
											)}
										</>
									)}
								</div>
							)}

							<h3 className="set-h3">连接设置</h3>
							<div className="set-grid">
								<label className="set-field">
									<span>服务地址</span>
									<input
										className="input"
										value={voice.url}
										placeholder="http://127.0.0.1:3900"
										onChange={(e) => setVoice((v) => ({...v, url: e.target.value}))}
									/>
								</label>
								<label className="set-field">
									<span>服务 API Key（可选）</span>
									<div className="set-key-row">
										<input
											className="input"
											type={showVoiceKey ? 'text' : 'password'}
											value={voice.apiKey}
											placeholder={voiceHasKey ? `已保存 ${data?.voice?.apiKeyMasked}，留空不修改` : '本地默认不需要'}
											autoComplete="off"
											onChange={(e) => setVoice((v) => ({...v, apiKey: e.target.value}))}
										/>
										<button className="btn ghost sm" onClick={() => setShowVoiceKey((x) => !x)} type="button">
											{showVoiceKey ? '隐藏' : '显示'}
										</button>
										{voiceHasKey && (
											<button className="btn ghost sm" onClick={clearVoiceKey} type="button">
												清除
											</button>
										)}
									</div>
								</label>
								<label className="set-field span-2">
									<span>启动方式</span>
									<label className="set-check">
										<input
											type="checkbox"
											checked={voice.autoStart}
											onChange={(e) => setVoice((v) => ({...v, autoStart: e.target.checked}))}
										/>
										<span>打开漫动 Studio 时自动启动配音引擎</span>
									</label>
								</label>
								<label className="set-field">
									<span>VoiceStudio 运行目录（留空自动查找）</span>
									<input
										className="input"
										value={voice.runtimePath}
										placeholder="留空自动查找；独立化后为漫动数据目录\\runtime\\voicestudio\\project"
										onChange={(e) => setVoice((v) => ({...v, runtimePath: e.target.value}))}
									/>
								</label>
								<label className="set-field">
									<span>VoiceStudio.exe 路径（留空自动查找）</span>
									<input
										className="input"
										value={voice.exePath}
										placeholder="可选：回退用桌面程序"
										onChange={(e) => setVoice((v) => ({...v, exePath: e.target.value}))}
									/>
								</label>
								<label className="set-field">
									<span>配音模型下载源（HuggingFace 镜像）</span>
									<input
										className="input"
										value={voice.hfEndpoint}
										placeholder="https://hf-mirror.com"
										onChange={(e) => setVoice((v) => ({...v, hfEndpoint: e.target.value}))}
									/>
								</label>
							</div>
							<div className="set-actions">
								<span style={{flex: 1}} />
								<button className="btn primary" onClick={saveVoice} disabled={savingVoice}>
									{savingVoice ? '保存中…' : '保存连接设置'}
								</button>
							</div>

							<h3 className="set-h3">云端配音（备用通道）</h3>
							<div className="set-hint-line" style={{opacity: 0.85}}>
								配置 OpenAI 兼容的文本转语音接口（如硅基流动、OpenAI）。本地配音引擎不可用时自动改用云端合成，无需安装 VoiceStudio 也能出声音。
							</div>
							<div className="set-grid">
								<label className="set-field span-2">
									<span>使用方式</span>
									<select
										className="input"
										value={voice.cloudMode}
										onChange={(e) => setVoice((v) => ({...v, cloudMode: e.target.value as VoiceForm['cloudMode']}))}
									>
										<option value="auto">自动（推荐）：本地引擎优先，不可用时用云端</option>
										<option value="cloud">仅云端：不依赖本地配音引擎</option>
										<option value="local">仅本地：不使用云端</option>
									</select>
								</label>
								<label className="set-field span-2">
									<span>接口地址（Base URL）</span>
									<input
										className="input"
										value={voice.cloudBaseUrl}
										placeholder="https://api.siliconflow.cn/v1 或 https://api.openai.com/v1"
										onChange={(e) => setVoice((v) => ({...v, cloudBaseUrl: e.target.value}))}
									/>
								</label>
								<label className="set-field">
									<span>API Key</span>
									<div className="set-key-row">
										<input
											className="input"
											type={showCloudKey ? 'text' : 'password'}
											value={voice.cloudApiKey}
											placeholder={cloudHasKey ? `已保存 ${data?.voice?.cloud?.apiKeyMasked}，留空不修改` : 'sk-…'}
											autoComplete="off"
											onChange={(e) => setVoice((v) => ({...v, cloudApiKey: e.target.value}))}
										/>
										<button className="btn ghost sm" onClick={() => setShowCloudKey((x) => !x)} type="button">
											{showCloudKey ? '隐藏' : '显示'}
										</button>
										{cloudHasKey && (
											<button className="btn ghost sm" onClick={clearCloudKey} type="button">
												清除
											</button>
										)}
									</div>
								</label>
								<label className="set-field">
									<span>模型</span>
									<input
										className="input"
										value={voice.cloudModel}
										placeholder="FunAudioLLM/CosyVoice2-0.5B 或 gpt-4o-mini-tts"
										onChange={(e) => setVoice((v) => ({...v, cloudModel: e.target.value}))}
									/>
								</label>
								<label className="set-field span-2">
									<span>默认音色</span>
									<input
										className="input"
										value={voice.cloudVoice}
										placeholder="如 FunAudioLLM/CosyVoice2-0.5B:alex（硅基流动）或 alloy（OpenAI）"
										onChange={(e) => setVoice((v) => ({...v, cloudVoice: e.target.value}))}
									/>
								</label>
							</div>
							<div className="set-actions">
								<span style={{flex: 1}} />
								{cloudTestResult && (
									<span className="set-hint-line" style={{color: cloudTestResult.ok ? '#7be0a2' : '#ff9aa3', marginRight: 12}}>
										{cloudTestResult.message}
									</span>
								)}
								<button className="btn ghost" onClick={testCloudTts} disabled={testingCloud || !voice.cloudBaseUrl.trim()}>
									{testingCloud ? '测试中…' : '测试连接'}
								</button>
								<button className="btn primary" onClick={saveVoice} disabled={savingVoice}>
									{savingVoice ? '保存中…' : '保存配音设置'}
								</button>
							</div>

							<h3 className="set-h3">VoiceStudio 设置</h3>
							{nativeLoading && !native ? (
								<div className="set-empty">正在读取配音引擎设置…</div>
							) : !native ? (
								<div className="set-empty">
									<IconInfo size={13} /> {nativeError || '配音引擎在线后这里会显示 VoiceStudio 的详细设置'}
								</div>
							) : (
								<>
									<div className="set-grid">
										<label className="set-field">
											<span>性能档位</span>
											<select
												className="input"
												value={nativeForm.profile}
												onChange={(e) => setNativeForm((f) => ({...f, profile: e.target.value}))}
											>
												{PROFILES.map((p) => (
													<option key={p.id} value={p.id}>
														{p.label}
													</option>
												))}
											</select>
										</label>
										<label className="set-field">
											<span>计算设备（重启引擎后生效）</span>
											<select
												className="input"
												value={nativeForm.device}
												onChange={(e) => setNativeForm((f) => ({...f, device: e.target.value}))}
											>
												{(native.device?.choices ?? ['auto', 'cuda', 'cpu']).map((c: string) => (
													<option key={c} value={c}>
														{c === 'auto' ? 'auto · 自动' : c}
													</option>
												))}
											</select>
										</label>
										<label className="set-field">
											<span>模型下载源</span>
											<select
												className="input"
												value={
													nativeForm.mirrorMode === 'auto'
														? '__auto'
														: MIRROR_PRESETS.some((m) => m.url === nativeForm.mirrorUrl)
															? nativeForm.mirrorUrl
															: '__custom'
												}
												onChange={(e) => {
													const val = e.target.value;
													if (val === '__auto') setNativeForm((f) => ({...f, mirrorMode: 'auto'}));
													else if (val === '__custom') setNativeForm((f) => ({...f, mirrorMode: 'manual'}));
													else setNativeForm((f) => ({...f, mirrorMode: 'manual', mirrorUrl: val}));
												}}
											>
												<option value="">Hugging Face 官方</option>
												<option value="https://hf-mirror.com">hf-mirror.com（国内镜像）</option>
												<option value="__auto">自动选择</option>
												<option value="__custom">自定义地址…</option>
											</select>
										</label>
										<label className="set-field">
											<span>历史生成保留条数（0 = 不限）</span>
											<input
												className="input"
												type="number"
												min={0}
												max={100000}
												value={nativeForm.historyRetention}
												onChange={(e) => setNativeForm((f) => ({...f, historyRetention: e.target.value}))}
											/>
										</label>
										{nativeForm.mirrorMode !== 'auto' &&
											!MIRROR_PRESETS.some((m) => m.url === nativeForm.mirrorUrl) && (
												<label className="set-field span-2">
													<span>自定义镜像地址</span>
													<input
														className="input"
														value={nativeForm.mirrorUrl}
														placeholder="https://hf-mirror.com"
														onChange={(e) => setNativeForm((f) => ({...f, mirrorUrl: e.target.value}))}
													/>
												</label>
											)}
										<label className="set-field span-2">
											<span>
												HuggingFace Token（可选）
												{hfTokenSet ? (
													<em className="set-badge ok">
														已设置{hfTokenSource?.masked ? ` ${hfTokenSource.masked}` : ''}
													</em>
												) : (
													<em className="set-badge">未设置</em>
												)}
											</span>
											<div className="set-key-row">
												<input
													className="input"
													type="password"
													value={nativeForm.hfToken}
													placeholder="下载受限模型时需要，留空不修改"
													autoComplete="off"
													onChange={(e) => setNativeForm((f) => ({...f, hfToken: e.target.value}))}
												/>
												{hfTokenSet && (
													<button className="btn ghost sm" onClick={clearHfToken} type="button">
														清除
													</button>
												)}
											</div>
										</label>
									</div>

									<div className="set-current">
										<div className="set-current-title">配音引擎信息</div>
										<div className="set-kv">
											<span>当前模型</span>
											<b>
												{native.engines?.activeModel ?? '—'}
												{native.engines?.backends?.[0]?.displayName
													? `（${native.engines.backends[0].displayName}）`
													: ''}
											</b>
											<span>模型缓存目录</span>
											<b className="mono">{native.modelsDir?.effective || '—'}</b>
											<span>当前计算设备</span>
											<b>
												{native.device?.effective_family ?? native.device?.applied ?? '—'}
												{native.device?.restart_required ? '（有改动，重启引擎后生效）' : ''}
											</b>
											<span>下载源当前生效</span>
											<b className="mono">
												{native.mirror?.effective || 'https://huggingface.co'}
												{native.mirror?.mode === 'auto' ? '（自动选择）' : ''}
											</b>
										</div>
									</div>

									<div className="set-actions">
										<span style={{flex: 1}} />
										<button className="btn primary" onClick={saveNative} disabled={nativeSaving}>
											{nativeSaving ? '保存中…' : '保存配音引擎设置'}
										</button>
									</div>
								</>
							)}
						</div>
					) : (
						<div className="settings-body">
							<h2>开源软件声明</h2>
							<p className="settings-desc">
								<b>{APP_INFO.name}</b>（{APP_INFO.englishName}）以 <b>{APP_INFO.license}</b> 协议开源。
								{APP_INFO.description}
							</p>
							<p className="settings-desc">
								本软件使用了以下优秀的开源软件与模型服务，感谢它们的作者与社区：
							</p>

							{THIRD_PARTY_GROUPS.map((g) => (
								<div key={g.title} className="notice-group">
									<h3>{g.title}</h3>
									{g.note && <p className="notice-note">{g.note}</p>}
									<div className="notice-list">
										{g.items.map((it) => (
											<div key={it.name} className="notice-item">
												<div className="notice-main">
													<div className="notice-name">
														{it.name}
														{it.version && <span className="notice-ver">v{it.version}</span>}
													</div>
													<div className="notice-purpose">{it.purpose}</div>
												</div>
												<div className="notice-side">
													<span className={`notice-license${/AGPL|Remotion License/.test(it.license) ? ' warn' : ''}`}>
														{it.license}
													</span>
													{it.url && (
														<a href={it.url} target="_blank" rel="noreferrer" className="notice-link">
															项目主页 ↗
														</a>
													)}
												</div>
											</div>
										))}
									</div>
								</div>
							))}

							<p className="notice-disclaimer">{DISCLAIMER}</p>
						</div>
					)}
				</section>
			</div>
		</div>
	);
};
