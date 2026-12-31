// codex Agent 封装：把「codex exec」包装成可流式输出的对话
// 复用用户 ~/.codex 里的登录与模型配置，零额外配置即可用。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';

/**
 * 找 codex 可执行文件，优先级：
 * 1. 设置里指定的路径 / 环境变量 CODEX_BIN / MJ_CODEX_BIN
 * 2. 软件内置的 codex（安装包 tools/codex，开箱即用）
 * 3. ~/.codex/.sandbox-bin/codex.exe（WorkBuddy 内置的沙箱版，通常已登录）
 * 4. PATH 里的 codex
 */
export const findCodex = (customBin = '') => {
	if (customBin && fs.existsSync(customBin)) return customBin;
	if (process.env.MJ_CODEX_BIN) return process.env.MJ_CODEX_BIN;
	if (process.env.CODEX_BIN) return process.env.CODEX_BIN;
	const home = os.homedir();
	const candidates = [
		// 打包后：<安装目录>/resources/app/tools/codex/bin/codex.exe
		path.join(process.resourcesPath ?? '', 'app', 'tools', 'codex', 'bin', 'codex.exe'),
		// 开发态：项目根目录 tools/codex/bin/codex.exe
		path.join(process.cwd(), 'tools', 'codex', 'bin', 'codex.exe'),
		path.join(home, '.codex', '.sandbox-bin', 'codex.exe'),
		path.join(home, '.codex', '.sandbox-bin', 'codex'),
	];
	for (const c of candidates) {
		if (c && fs.existsSync(c)) return c;
	}
	return 'codex';
};

export const codexAvailable = (customBin = '') => {
	const bin = findCodex(customBin);
	if (bin === 'codex') {
		// 回退到 PATH 查找
		try {
			const which = spawn(process.platform === 'win32' ? 'where' : 'which', [bin], {shell: true});
			return new Promise((resolve) => {
				which.stdout.on('data', () => resolve(true));
				which.stderr.on('data', () => {});
				which.on('close', (c) => resolve(c === 0));
				which.on('error', () => resolve(false));
			});
		} catch {
			return false;
		}
	}
	return fs.existsSync(bin);
};

/**
 * 启动一次 codex exec，流式回调每条消息。
 * @param {object} opts
 * @param {string} opts.cwd 工作目录（工程目录）
 * @param {string} opts.prompt 用户/系统给 Agent 的提示词
 * @param {string[]} [opts.images] 附带的图片绝对路径（给 Agent 看）
 * @param {(evt: object) => void} opts.onEvent 每解析到一条事件就回调
 * @returns {Promise<{ok: boolean, text: string}>}
 */
// 正在运行的 Agent 子进程（按工程目录），用于「停止」按钮
const running = new Map();
export const isAgentRunning = (cwd) => running.has(cwd);
export const stopAgent = (cwd) => {
	const child = running.get(cwd);
	if (!child) return false;
	try {
		child.kill();
		return true;
	} catch {
		return false;
	}
};

export const runAgent = ({cwd, prompt, images = [], onEvent = () => {}, agentConfig = null, env = {}}) => {
	return new Promise((resolve) => {
		const bin = findCodex(agentConfig?.codexBin);
		const args = [
			'exec',
			'--json',
			'--skip-git-repo-check',
			'-s',
			'danger-full-access',
			'-C',
			cwd,
		];

		// 自定义 API：用 codex 的 -c 覆盖模型与 provider；密钥通过环境变量传入，不落在命令行里
		const childExtraEnv = {...env};
		if (agentConfig?.mode === 'custom' && agentConfig.baseUrl) {
			if (agentConfig.model) args.push('-m', agentConfig.model);
			args.push('-c', 'model_provider="mandong"');
			args.push('-c', 'model_providers.mandong.name="mandong"');
			args.push('-c', `model_providers.mandong.base_url=${JSON.stringify(agentConfig.baseUrl)}`);
			args.push('-c', `model_providers.mandong.wire_api=${JSON.stringify(agentConfig.wireApi || 'responses')}`);
			args.push('-c', 'model_providers.mandong.env_key="MANDONG_API_KEY"');
			if (agentConfig.apiKey) childExtraEnv.MANDONG_API_KEY = agentConfig.apiKey;
			if (agentConfig.reasoningEffort) {
				args.push('-c', `model_reasoning_effort=${JSON.stringify(agentConfig.reasoningEffort)}`);
			}
		}
		for (const img of images) {
			if (fs.existsSync(img)) {
				args.push('-i', img);
			}
		}

		let child;
		try {
			child = spawn(bin, args, {
				cwd,
				env: {...process.env, ...childExtraEnv},
				shell: false,
				stdio: ['pipe', 'pipe', 'pipe'],
			});
		} catch (err) {
			onEvent({type: 'error', message: String(err?.message ?? err)});
			resolve({ok: false, text: String(err?.message ?? err)});
			return;
		}
		running.set(cwd, child);

		let buf = '';
		let finalText = '';
		let errored = false;

		child.stdout.on('data', (chunk) => {
			buf += chunk.toString('utf8');
			let idx;
			while ((idx = buf.indexOf('\n')) >= 0) {
				const line = buf.slice(0, idx).trim();
				buf = buf.slice(idx + 1);
				if (!line) continue;
				let obj;
				try {
					obj = JSON.parse(line);
				} catch {
					continue;
				}
				// codex --json 每行一个事件对象
				const evt = normalizeEvent(obj, cwd);
				if (evt) {
					if (evt.type === 'text' && evt.text) finalText += evt.text;
					onEvent(evt);
				}
			}
		});

		child.stderr.on('data', (chunk) => {
			const s = chunk.toString('utf8');
			onEvent({type: 'log', message: s.trim()});
		});

		child.on('error', (err) => {
			errored = true;
			onEvent({type: 'error', message: String(err?.message ?? err)});
			resolve({ok: false, text: String(err?.message ?? err)});
		});

		child.on('close', (code) => {
			if (running.get(cwd) === child) running.delete(cwd);
			if (errored) return;
			if (code !== 0) {
				const stopped = child.killed || child.killSignal;
				onEvent({type: 'error', message: stopped ? '已停止本次任务' : `Agent 退出码 ${code}`});
				resolve({ok: false, text: finalText || `Agent 退出码 ${code}`});
				return;
			}
			onEvent({type: 'done'});
			resolve({ok: true, text: finalText});
		});

		// 写入提示词
		child.stdin.write(prompt);
		child.stdin.end();
	});
};

// 把又长又难懂的命令行变成人话，例如：
//   node "C:\\...\\mj.mjs" --project "C:\\..." sheet -n 8   →   mj sheet · 抽帧自检
const MJ_LABELS = {
	info: '查看素材',
	assets: '查看素材',
	analyze: '分析素材',
	voices: '查看音色',
	tts: '生成配音',
	check: '类型检查',
	duration: '计算时长',
	sheet: '抽帧自检',
	still: '渲染静帧',
	compile: '编译预览',
	render: '渲染成片',
	init: '初始化工程',
	doctor: '环境自检',
};

const SHELL_WRAPPER = /^"?[^"]*(?:shell|cmd)(?:\.exe)?"?\s+-Command\s+/i;

const baseName = (p) => String(p).replace(/["']/g, '').split(/[\\/]/).filter(Boolean).pop() ?? '';

export const prettyCommand = (raw) => {
	const cmd = String(raw ?? '').replace(/\s+/g, ' ').trim();
	const mj = cmd.match(/mj\.mjs["']?\s+(?:--project\s+(?:"[^"]+"|\S+)\s+)?([a-z][a-z-]*)/i);
	if (mj) {
		const sub = mj[1].toLowerCase();
		return `mj ${sub} · ${MJ_LABELS[sub] ?? '运行中'}`;
	}
	// 去掉外壳，只留真正执行的命令
	let inner = cmd.replace(SHELL_WRAPPER, '').replace(/^['"]|['"]$/g, '').trim();
	if (!inner) inner = cmd;

	// 常见的文件/搜索操作翻译成人话
	if (/^Get-Content\b/i.test(inner)) {
		const files = [...inner.matchAll(/Get-Content\s+(?:-LiteralPath\s+)?(?:"([^"]+)"|'([^']+)'|([^\s;|]+))/gi)].map((m) =>
			baseName(m[1] ?? m[2] ?? m[3] ?? ''),
		);
		if (files.length === 1) return `读取 ${files[0]}`;
		if (files.length > 1) return `读取 ${files.slice(0, 2).join('、')} 等 ${files.length} 个文件`;
		return '读取文件';
	}
	if (/^Set-Content\b|^Out-File\b|^Add-Content\b/i.test(inner)) {
		const m = inner.match(/(?:-LiteralPath|-Path|-FilePath)\s+["']?([^"';|]+)/i);
		return `写入 ${m ? baseName(m[1]) : '文件'}`;
	}
	if (/^(Get-ChildItem|dir|ls)\b/i.test(inner)) return '查看目录';
	if (/^(rg|grep|Select-String)\b/i.test(inner)) {
		const m = inner.match(/^(?:rg|grep|Select-String)\s+(?:-[a-zA-Z-]+\s+)*["']([^"']{1,40})["']/i);
		return m ? `搜索代码「${m[1]}」` : '搜索代码';
	}
	if (/^node\s+(-e|--input-type|-p)/i.test(inner)) return '运行临时脚本';
	if (/^Get-Process\b|^tasklist\b/i.test(inner)) return '查看进程';
	if (/^New-Item\b/i.test(inner)) return '创建文件/目录';
	return inner.length > 96 ? inner.slice(0, 96) + '…' : inner;
};

/**
 * 把 codex 的事件对象规整成统一结构。
 * codex --json 的典型字段：
 *  - {type:'assistant', message:{content:[{type:'output_text',text}]}}
 *  - {type:'agent_message', message:{...}}
 *  - {type:'item.completed'/'turn.completed'/'result', ...}
 * 尽力提取文本即可。
 */
const normalizeEvent = (obj, cwd) => {
	const type = obj.type;
	if (type === 'error' || type === 'failed' || type === 'turn.failed') {
		const msg =
			obj.message ??
			obj.error?.message ??
			(typeof obj.error === 'string' ? obj.error : null) ??
			'未知错误';
		return {type: 'error', message: String(msg)};
	}

	// 新版 codex --json：事件都包在 item 里
	if (type === 'item.completed' && obj.item) {
		const item = obj.item;
		if (item.type === 'agent_message' && typeof item.text === 'string' && item.text.trim()) {
			return {type: 'text', text: item.text};
		}
		if (item.type === 'file_change') {
			const relPath = (f) => {
				const relp = path.relative(cwd || process.cwd(), path.resolve(f));
				return relp && !relp.startsWith('..') && !path.isAbsolute(relp) ? relp.split(path.sep).join('/') : baseName(f);
			};
			const files = (item.changes ?? []).map((c) => relPath(c.path ?? c.file ?? '')).filter(Boolean);
			return {
				type: 'tool',
				id: item.id,
				command: `修改文件 ${files.join('、') || ''}`.trim(),
				done: true,
				ok: true,
			};
		}
		if (item.type === 'command_execution' && typeof item.command === 'string') {
			// 命令执行结束：只回传状态，不再刷一条新记录
			// 退出码 1 常见于 rg/grep 没搜到结果，不算失败
			const ok = item.exit_code === 0 || item.exit_code === 1 || item.exit_code === null;
			return {type: 'tool_done', id: item.id, ok, exitCode: item.exit_code};
		}
		// codex 的配置提示等噪音（item.type === 'error'）不当成错误弹给用户
		return null;
	}
	if (type === 'item.started' && obj.item) {
		const item = obj.item;
		if (item.type === 'command_execution' && typeof item.command === 'string') {
			return {type: 'tool', id: item.id, command: prettyCommand(item.command), raw: item.command, done: false};
		}
		return null;
	}
	if (type === 'turn.started' || type === 'thread.started' || type === 'turn.completed' || type === 'item.updated') {
		return null;
	}

	// 兼容旧版事件结构
	const texts = [];
	const collect = (node) => {
		if (!node) return;
		if (typeof node === 'string') {
			texts.push(node);
			return;
		}
		if (Array.isArray(node)) {
			for (const n of node) collect(n);
			return;
		}
		if (typeof node === 'object') {
			if (node.type === 'output_text' || node.type === 'text') {
				if (typeof node.text === 'string') texts.push(node.text);
			}
			for (const k of ['content', 'text', 'message', 'items']) {
				if (node[k] !== undefined) collect(node[k]);
			}
		}
	};

	const msg = obj.message ?? obj;
	collect(msg);

	const text = texts.filter(Boolean).join('').trim();
	if (text) {
		return {type: 'text', text};
	}

	if (type === 'command_execution' || type === 'tool_call') {
		const cmd = obj.command ?? obj.tool_name ?? '';
		if (cmd) return {type: 'tool', command: cmd};
	}
	if (type === 'agent_message') {
		return {type: 'status', message: obj.message ?? ''};
	}
	return null;
};
