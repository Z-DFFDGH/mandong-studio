// 代码面板：编辑 Main.tsx 等源码，实时类型检查 + 刷新预览
import React, {useEffect, useState} from 'react';
import {api} from '../api';
import {CodeEditor} from './CodeEditor';
import {IconCheck, IconLoader, IconRefresh} from './Icons';

interface CodePanelProps {
	projectId: string;
	onRefreshPreview?: () => void;
	onChanged?: () => void;
	onToast?: (text: string, kind?: 'info' | 'ok' | 'error') => void;
}

const FILES = [
	{key: 'main', file: 'src/Main.tsx', label: 'Main.tsx', lang: 'tsx' as const},
	{key: 'root', file: 'src/Root.tsx', label: 'Root.tsx', lang: 'tsx' as const},
	{key: 'voice', file: 'voice.json', label: 'voice.json', lang: 'json' as const},
];

export const CodePanel: React.FC<CodePanelProps> = ({projectId, onRefreshPreview, onChanged, onToast}) => {
	const [active, setActive] = useState('main');
	const [contents, setContents] = useState<Record<string, string>>({});
	const [dirty, setDirty] = useState<Record<string, boolean>>({});
	const [check, setCheck] = useState<{ok: boolean; text: string} | null>(null);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (!projectId) return;
		setCheck(null);
		setDirty({});
		(async () => {
			try {
				const r = await api.get(`/api/projects/${projectId}/code`);
				setContents({
					main: r.main ?? '',
					root: r.root ?? '',
					voice: r.voice ?? '',
				});
			} catch (e: any) {
				onToast?.('读取代码失败：' + (e?.message ?? e), 'error');
			}
		})();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [projectId]);

	const current = FILES.find((f) => f.key === active)!;
	const value = contents[active] ?? '';

	const save = async (content: string) => {
		setSaving(true);
		try {
			const r = await api.put(`/api/projects/${projectId}/code`, {
				file: current.file,
				content,
			});
			setCheck(r.check ?? null);
			setDirty((d) => ({...d, [active]: false}));
			onRefreshPreview?.();
			onChanged?.();
			if (r.check?.ok) onToast?.(`${current.label} 已保存`, 'ok');
			else onToast?.('已保存，但类型检查有问题', 'error');
		} catch (e: any) {
			setCheck({ok: false, text: '保存失败：' + (e?.message ?? e)});
			onToast?.('保存失败：' + (e?.message ?? e), 'error');
		} finally {
			setSaving(false);
		}
	};

	const runCheck = async () => {
		try {
			const r = await api.post(`/api/projects/${projectId}/check`);
			setCheck(r);
			onToast?.(r.ok ? '类型检查通过' : '类型检查有问题', r.ok ? 'ok' : 'error');
		} catch (e: any) {
			setCheck({ok: false, text: String(e?.message ?? e)});
		}
	};

	return (
		<div className="code-panel">
			<div className="code-tabs">
				{FILES.map((f) => (
					<button
						key={f.key}
						className={`code-tab${active === f.key ? ' active' : ''}`}
						onClick={() => setActive(f.key)}
					>
						{f.label}
						{dirty[f.key] ? ' •' : ''}
					</button>
				))}
				<span style={{flex: 1}} />
				<button className="btn ghost sm" onClick={runCheck}>
					<IconCheck size={13} />
					检查
				</button>
			</div>

			<div className="code-area">
				<CodeEditor
					value={value}
					language={current.lang}
					onChange={(v) => {
						setContents((c) => ({...c, [active]: v}));
						setDirty((d) => ({...d, [active]: true}));
					}}
				/>
			</div>

			<div className="code-foot">
				<button className="btn primary sm" onClick={() => save(value)} disabled={saving}>
					{saving ? <IconLoader size={13} /> : <IconRefresh size={13} />}
					{saving ? '保存中…' : '保存并刷新预览'}
				</button>
				{check ? (
					<span className={`code-status ${check.ok ? 'ok' : 'err'}`}>
						{check.ok ? '✓ ' + check.text : check.text}
					</span>
				) : (
					<span className="code-status" style={{color: 'var(--text-3)'}}>
						修改后点击保存，右侧预览会自动更新
					</span>
				)}
			</div>
		</div>
	);
};
