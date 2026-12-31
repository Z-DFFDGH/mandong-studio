// Agent 对话区：SSE 流式接收 Agent 输出
import React, {useEffect, useRef, useState} from 'react';
import {getServerBase} from '../api';
import {IconSend, IconSparkles, IconWand, IconX} from './Icons';

export interface ChatEntry {
	id: string;
	role: 'user' | 'assistant' | 'tool' | 'error' | 'status';
	content: string;
	/** 工具记录的执行状态：running 执行中 / done 完成 / fail 失败 */
	status?: 'running' | 'done' | 'fail';
	/** 对应 codex 的工具调用 id，用来把 tool_done 事件匹配回同一条记录 */
	commandId?: string;
}

interface ChatProps {
	projectId: string;
	entries: ChatEntry[];
	/** 用函数式更新，避免连续事件在同一帧里互相覆盖 */
	onEntriesChange: (updater: (prev: ChatEntry[]) => ChatEntry[]) => void;
	busy: boolean;
	onBusyChange: (b: boolean) => void;
	onDone?: () => void;
	onToast?: (text: string, kind?: 'info' | 'ok' | 'error') => void;
}

const SUGGESTIONS = [
	'做一个雨夜街头两人重逢的片段，先给一句开场独白',
	'让两个角色从左右走进画面，镜头慢慢推近',
	'写一段 6 句左右的对话，配上旁白和字幕',
	'把画面改成清晨的教室，节奏放慢一点',
];

const fmtElapsed = (ms: number) => {
	const s = Math.max(0, Math.floor(ms / 1000));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const Chat: React.FC<ChatProps> = ({
	projectId,
	entries,
	onEntriesChange,
	busy,
	onBusyChange,
	onDone,
	onToast,
}) => {
	const [input, setInput] = useState('');
	const [elapsed, setElapsed] = useState(0);
	const listRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLTextAreaElement>(null);
	const busyRef = useRef(false);
	busyRef.current = busy;
	const startedAtRef = useRef(0);

	useEffect(() => {
		requestAnimationFrame(() => {
			if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
		});
	}, [entries]);

	// 运行中计时，让用户知道 Agent 还在干活
	useEffect(() => {
		if (!busy) {
			setElapsed(0);
			return;
		}
		startedAtRef.current = startedAtRef.current || Date.now();
		const timer = setInterval(() => setElapsed(Date.now() - startedAtRef.current), 500);
		return () => clearInterval(timer);
	}, [busy]);

	// 输入框自适应高度
	useEffect(() => {
		const el = inputRef.current;
		if (!el) return;
		el.style.height = 'auto';
		el.style.height = Math.min(160, el.scrollHeight) + 'px';
	}, [input]);

	const append = (entry: ChatEntry) => {
		onEntriesChange((prev) => [...prev, entry]);
	};

	const send = async (override?: string) => {
		const text = (override ?? input).trim();
		if (!text || busyRef.current) return;
		if (!projectId) {
			onToast?.('请先新建工程', 'error');
			return;
		}
		setInput('');
		append({id: uid(), role: 'user', content: text});
		onBusyChange(true);
		startedAtRef.current = Date.now();

		const assistantId = uid();
		append({id: assistantId, role: 'assistant', content: ''});

		try {
			const base = await getServerBase();
			const res = await fetch(`${base}/api/projects/${projectId}/agent`, {
				method: 'POST',
				headers: {'Content-Type': 'application/json'},
				body: JSON.stringify({message: text}),
			});

			if (!res.ok || !res.body) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || `Agent 请求失败 ${res.status}`);
			}

			const reader = res.body.getReader();
			const decoder = new TextDecoder();
			let buffer = '';

			const appendAssistant = (text: string) => {
				onEntriesChange((prev) => {
					const idx = prev.findIndex((e) => e.id === assistantId);
					if (idx >= 0 && !prev[idx].content.trim()) {
						// 第一条文本填进占位气泡
						const next = [...prev];
						next[idx] = {...next[idx], content: text};
						return next;
					}
					// 后续的过程播报 / 最终回复各占一个气泡，避免挤成一整段
					return [...prev, {id: uid(), role: 'assistant', content: text}];
				});
			};

			while (true) {
				const {done, value} = await reader.read();
				if (done) break;
				buffer += decoder.decode(value, {stream: true});
				const lines = buffer.split('\n');
				buffer = lines.pop() ?? '';
				for (const line of lines) {
					if (!line.startsWith('data: ')) continue;
					const payload = line.slice(6).trim();
					if (!payload) continue;
					let evt: any;
					try {
						evt = JSON.parse(payload);
					} catch {
						continue;
					}
					if (evt.type === 'text' && evt.text) {
						appendAssistant(evt.text);
					} else if (evt.type === 'tool' && evt.command) {
						append({
							id: uid(),
							role: 'tool',
							content: evt.command,
							status: evt.done ? (evt.ok === false ? 'fail' : 'done') : 'running',
							commandId: evt.id,
						});
					} else if (evt.type === 'tool_done' && evt.id) {
						onEntriesChange((prev) => {
							const idx = prev.findIndex((e) => e.role === 'tool' && e.commandId === evt.id);
							if (idx < 0) return prev;
							const next = [...prev];
							next[idx] = {...next[idx], status: evt.ok ? 'done' : 'fail'};
							return next;
						});
					} else if (evt.type === 'error') {
						append({id: uid(), role: 'error', content: evt.message ?? '出错'});
					}
				}
			}
		} catch (e: any) {
			append({id: uid(), role: 'error', content: String(e?.message ?? e)});
		} finally {
			startedAtRef.current = 0;
			onBusyChange(false);
			onDone?.();
		}
	};

	const stop = async () => {
		try {
			const base = await getServerBase();
			await fetch(`${base}/api/projects/${projectId}/agent/stop`, {method: 'POST'});
			onToast?.('正在停止 Agent…', 'info');
		} catch {
			/* ignore */
		}
	};

	// 只有「运行结束后」的最后一条助手消息才是最终回复，其余都是过程播报
	const assistantWithText = entries.filter((e) => e.role === 'assistant' && e.content.trim());
	const finalAssistantId = !busy ? assistantWithText[assistantWithText.length - 1]?.id : null;

	return (
		<div className="chat">
			<div className="chat-list" ref={listRef}>
				{entries.length === 0 ? (
					<div className="chat-empty">
						<div className="orb">
							<IconSparkles size={24} />
						</div>
						<h2>描述你想要的画面</h2>
						<p>
							Agent 会先看你的素材，再写台词、配音、编排立绘入场和镜头运镜，
							写完后自动刷新右侧预览。试着这样说：
						</p>
						<div className="suggestions">
							{SUGGESTIONS.map((s) => (
								<button
									key={s}
									className="suggestion"
									onClick={() => {
										setInput(s);
										inputRef.current?.focus();
									}}
								>
									{s}
								</button>
							))}
						</div>
					</div>
				) : (
					entries.map((e, i) => {
						if (e.role === 'tool') {
							const st = e.status ?? 'done';
							return (
								<div key={e.id} className={`tool-line ${st}`}>
									{st === 'running' ? (
										<span className="tool-spin" />
									) : (
										<IconWand size={13} style={{color: st === 'fail' ? 'var(--err, #ff6b6b)' : 'var(--warn)', flexShrink: 0}} />
									)}
									<span className="tool-text">{e.content}</span>
									{st === 'fail' && <span className="tool-flag">未成功</span>}
								</div>
							);
						}
						const isUser = e.role === 'user';
						const isError = e.role === 'error';
						const isPendingAssistant = e.role === 'assistant' && !e.content.trim();
						// 空占位的 assistant 气泡只在它是最后一条且正在运行时显示打字动画
						if (isPendingAssistant && !(busy && i === entries.length - 1)) {
							return null;
						}
						// 过程播报（非最后一条的助手消息，或运行中的助手消息）折叠成一行小字，
						// 只有最终回复才用大气的对话气泡显示
						if (e.role === 'assistant' && e.content.trim() && e.id !== finalAssistantId) {
							return (
								<div key={e.id} className="note-line">
									<IconSparkles size={12} style={{flexShrink: 0, marginTop: 3, color: 'var(--text-3)'}} />
									<span>{e.content}</span>
								</div>
							);
						}
						return (
							<div key={e.id} className={`msg ${isUser ? 'user' : isError ? 'error' : 'assistant'}`}>
								<div className={`avatar ${isUser ? 'user' : 'bot'}`}>
									{isUser ? '你' : isError ? '!' : <IconSparkles size={14} />}
								</div>
								<div className="bubble">
									{e.content ||
										(isPendingAssistant ? (
											<span className="typing">
												<i />
												<i />
												<i />
											</span>
										) : (
											''
										))}
								</div>
							</div>
						);
					})
				)}
				{busy && (
					<div className="agent-running">
						<span className="tool-spin" />
						<span>Agent 正在工作… 已用时 {fmtElapsed(elapsed)}</span>
						<button className="mini-btn" onClick={stop} title="停止本次任务">
							<IconX size={11} />
							停止
						</button>
					</div>
				)}
			</div>

			<div className="composer-wrap">
				<div className="composer">
					<textarea
						ref={inputRef}
						value={input}
						onChange={(e) => setInput(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === 'Enter' && !e.shiftKey) {
								e.preventDefault();
								send();
							}
						}}
						placeholder="描述你要的视频效果…  Enter 发送，Shift+Enter 换行"
						rows={1}
					/>
					<button
						className="send-btn"
						onClick={() => send()}
						disabled={busy || !input.trim()}
						title="发送"
					>
						<IconSend size={16} />
					</button>
				</div>
			</div>
		</div>
	);
};

const uid = () => Math.random().toString(36).slice(2, 10);
