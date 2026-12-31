// 素材面板：拖拽/点击上传、分类展示、删除
import React, {useEffect, useRef, useState} from 'react';
import {api, Asset} from '../api';
import {IconImage, IconMic, IconTrash, IconUpload, IconVolume} from './Icons';

interface AssetsProps {
	projectId: string;
	refreshKey: number;
	onChanged?: () => void;
	onToast?: (text: string, kind?: 'info' | 'ok' | 'error') => void;
}

const categories = [
	{key: 'bg', label: '背景图', accept: 'image/*', hint: 'PNG / JPG / WebP，建议 16:9'},
	{key: 'char', label: '角色立绘', accept: 'image/png,image/webp', hint: '透明底 PNG，全身立绘'},
	{key: 'prop', label: '道具', accept: 'image/png,image/webp', hint: '透明底 PNG 道具图'},
	{key: 'sfx', label: '音效', accept: 'audio/*', hint: 'MP3 / WAV 短音效'},
	{key: 'bgm', label: '背景音乐', accept: 'audio/*', hint: 'MP3 / WAV 背景音乐'},
	{key: 'voice', label: '配音', accept: 'audio/*', hint: '已有配音文件'},
];

export const Assets: React.FC<AssetsProps> = ({projectId, refreshKey, onChanged, onToast}) => {
	const [assets, setAssets] = useState<Record<string, Asset>>({});
	const [busy, setBusy] = useState(false);
	const [uploadCat, setUploadCat] = useState('bg');
	const [over, setOver] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);

	const load = async () => {
		if (!projectId) return;
		try {
			const r = await api.get(`/api/projects/${projectId}/assets`);
			setAssets(r.assets ?? {});
		} catch (e: any) {
			onToast?.('读取素材失败：' + (e?.message ?? e), 'error');
		}
	};

	useEffect(() => {
		load();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [projectId, refreshKey]);

	const upload = async (files: FileList | File[] | null) => {
		if (!files || files.length === 0) return;
		if (!projectId) {
			onToast?.('请先新建工程', 'error');
			return;
		}
		setBusy(true);
		try {
			const list = Array.from(files);
			const r = await api.upload(projectId, list, uploadCat);
			const n = r.uploaded?.length ?? list.length;
			setAssets(r.assets ?? {});
			onChanged?.();
			onToast?.(`已上传 ${n} 个素材`, 'ok');
		} catch (e: any) {
			onToast?.('上传失败：' + (e?.message ?? e), 'error');
		} finally {
			setBusy(false);
			if (inputRef.current) inputRef.current.value = '';
		}
	};

	const grouped = categories
		.map((c) => ({
			...c,
			items: Object.values(assets).filter((a) => a.path.startsWith(`public/${c.key}/`)),
		}))
		.filter((g) => g.items.length > 0);

	const catInfo = categories.find((c) => c.key === uploadCat) ?? categories[0];

	return (
		<div className="assets">
			<div className="toolbar">
				<div className="seg">
					{categories.map((c) => (
						<button
							key={c.key}
							className={uploadCat === c.key ? 'on' : ''}
							onClick={() => setUploadCat(c.key)}
						>
							{c.label}
						</button>
					))}
				</div>
				<span style={{flex: 1}} />
				<button
					className="btn primary sm"
					disabled={busy}
					onClick={() => inputRef.current?.click()}
				>
					<IconUpload size={13} />
					{busy ? '上传中…' : `上传${catInfo.label}`}
				</button>
				<input
					ref={inputRef}
					type="file"
					multiple
					accept={catInfo.accept}
					style={{display: 'none'}}
					onChange={(e) => upload(e.target.files)}
				/>
			</div>

			<div
				className="assets-body"
				onDragOver={(e) => {
					e.preventDefault();
					setOver(true);
				}}
				onDragLeave={() => setOver(false)}
				onDrop={(e) => {
					e.preventDefault();
					setOver(false);
					upload(e.dataTransfer.files);
				}}
			>
				<div
					className={`dropzone${over ? ' over' : ''}`}
					onClick={() => inputRef.current?.click()}
				>
					<div className="dz-icon">
						<IconUpload size={20} />
					</div>
					<div className="dz-title">
						{over ? `松手即可上传为「${catInfo.label}」` : `拖拽文件到这里，或点击上传${catInfo.label}`}
					</div>
					<div className="dz-sub">{catInfo.hint}</div>
				</div>

				{grouped.length === 0 ? (
					<div className="empty-tip">
						还没有素材
						<br />
						先上传背景图和透明底角色立绘，Agent 才能开始编排画面
					</div>
				) : (
					grouped.map((g) => (
						<div key={g.key}>
							<div className="group-title">
								{g.label}
								<span className="count">{g.items.length}</span>
							</div>
							<div className="asset-grid">
								{g.items.map((a) => (
									<AssetCard
										key={a.path}
										asset={a}
										projectId={projectId}
										onDeleted={async () => {
											if (!window.confirm(`删除素材「${a.path.split('/').pop()}」？`)) return;
											try {
												const parts = a.path.replace('public/', '').split('/');
												const r = await api.del(`/api/projects/${projectId}/assets/${parts[0]}/${parts[1]}`);
												setAssets(r.assets ?? {});
												onChanged?.();
												onToast?.('素材已删除', 'ok');
											} catch (e: any) {
												onToast?.('删除失败：' + (e?.message ?? e), 'error');
											}
										}}
									/>
								))}
							</div>
						</div>
					))
				)}
			</div>
		</div>
	);
};

const AssetCard: React.FC<{asset: Asset; projectId: string; onDeleted: () => void}> = ({
	asset,
	projectId,
	onDeleted,
}) => {
	const [url, setUrl] = useState<string | null>(null);
	const isImage = !!asset.width;
	const name = asset.path.split('/').pop() ?? '';

	useEffect(() => {
		if (isImage) {
			api.fileUrl(projectId, asset.path.replace('public/', '')).then(setUrl);
		}
	}, [isImage, asset.path, projectId]);

	return (
		<div className="asset-card">
			{isImage ? (
				<div className={`asset-thumb${asset.hasAlpha ? ' alpha' : ''}`}>
					{url && (
						<div
							className="asset-thumb-inner"
							style={{backgroundImage: `url("${url}")`}}
						/>
					)}
				</div>
			) : (
				<div className="asset-audio">
					{asset.path.includes('/voice/') ? <IconMic size={26} /> : <IconVolume size={26} />}
				</div>
			)}
			<div className="asset-info">
				<div className="asset-name" title={name}>
					{name}
				</div>
				<div className="asset-dim">
					{asset.width ? `${asset.width}×${asset.height}` : ''}
					{asset.hasAlpha ? ' · 透明底' : ''}
					{asset.durationSec ? `${asset.durationSec.toFixed(1)}s` : ''}
					{asset.suggestedRole ? ` · ${roleLabel(asset.suggestedRole)}` : ''}
				</div>
			</div>
			<button className="asset-del" title="删除素材" onClick={onDeleted}>
				<IconTrash size={13} />
			</button>
		</div>
	);
};

const roleLabel = (r: string) => {
	if (r === 'char') return '角色';
	if (r === 'bg') return '背景';
	if (r === 'prop') return '道具';
	return r;
};
