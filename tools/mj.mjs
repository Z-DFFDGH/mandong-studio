#!/usr/bin/env node
// mj —— 漫动 Studio 命令行：Agent 与软件共用同一套能力
import fs from 'node:fs';
import path from 'node:path';
import {appNodeModules, appRoot, exists, readJson, resolveProject, toolsDir, writeJson} from './lib/paths.mjs';
import {analyzeProject, buildContactSheet, describeAssets} from './lib/analyze.mjs';
import * as voice from './lib/voice.mjs';
import {buildManifest, readVoiceConfig} from './lib/manifest.mjs';
import {typecheck} from './lib/typecheck.mjs';
import {compilePreview} from './lib/compile.mjs';
import * as render from './lib/render.mjs';
import {createProject, linkNodeModules} from './lib/scaffold.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0];
const flag = (name, fallback = null) => {
	const i = argv.indexOf(`--${name}`);
	if (i < 0) return fallback;
	const v = argv[i + 1];
	return v === undefined || v.startsWith('--') ? true : v;
};
const asJson = argv.includes('--json');
const project = resolveProject(argv);
const out = (obj, text) => {
	if (asJson) {
		process.stdout.write(JSON.stringify(obj, null, 2) + '\n');
	} else {
		process.stdout.write((typeof text === 'function' ? text(obj) : text) + '\n');
	}
};
/** 给软件主进程读的进度行 */
const emit = (obj) => process.stdout.write(`@@MJ@@${JSON.stringify(obj)}\n`);
const die = (msg) => {
	process.stderr.write(String(msg) + '\n');
	process.exit(1);
};

const resolveLineVoice = (cfg, line) => {
	if (line.voice) return line.voice;
	const c = cfg.characters?.[line.character];
	return c?.voice ?? 'default';
};
const resolveLineSpeed = (cfg, line) =>
	line.speed ?? cfg.characters?.[line.character]?.speed ?? 1;

const cmdInfo = async () => {
	const meta = readJson(path.join(project, 'project.json'), {}) ?? {};
	const assets = await analyzeProject(project);
	const cfg = readVoiceConfig(project);
	const {manifest, missing} = buildManifest(project, {write: false});
	const profiles = await voice.listProfiles();
	const vs = await voice.health();

	const lines = [];
	lines.push(`# 工程：${meta.name ?? '未命名'}  (${project})`);
	lines.push(
		`视频规格：${cfg.width}x${cfg.height} @ ${cfg.fps}fps  总时长 ${manifest.totalFrames} 帧 / ${(
			manifest.totalFrames / cfg.fps
		).toFixed(2)}s`,
	);
	lines.push('');
	lines.push('## 素材（public/ 下）');
	lines.push(describeAssets(assets));
	lines.push('');
	lines.push('## 可用音色（VoiceStudio）');
	if (!vs.ok) {
		lines.push(`- 配音服务不可用：${vs.error}（请先启动 VoiceStudio，默认 ${vs.url}）`);
	} else if (!profiles.length) {
		lines.push('- 没有克隆音色，可用 "default"');
	} else {
		for (const p of profiles) {
			lines.push(`- ${p.id}  ${p.name}${p.language ? `  (${p.language})` : ''}`);
		}
	}
	lines.push('');
	lines.push('## 台词与时间轴');
	if (!cfg.lines.length) {
		lines.push('- 还没有台词。在 voice.json 的 lines 里写，或直接让 Agent 写。');
	} else {
		for (const l of manifest.lines) {
			const flag2 = missing.includes(l.id) ? '  [未配音]' : '';
			lines.push(
				`- ${l.id}  帧 ${l.startFrame}~${l.endFrame} (${(l.startFrame / cfg.fps).toFixed(2)}s~${(
					l.endFrame / cfg.fps
				).toFixed(2)}s)  ${l.character ? `【${l.character}】` : ''}${l.text}${flag2}`,
			);
		}
	}
	lines.push('');
	lines.push('## 提示');
	lines.push('- 改台词 → 编辑 voice.json → 运行 mj tts');
	lines.push('- 改画面 → 编辑 src/Main.tsx / src/scenes/*.tsx → mj check → mj sheet');

	out(
		{meta, assets, config: cfg, manifest, missing, profiles, voiceStudio: vs},
		() => lines.join('\n'),
	);
};

const cmdTts = async () => {
	const cfg = readVoiceConfig(project);
	const only = flag('line');
	const force = argv.includes('--force');
	const vs = await voice.health();
	if (!vs.ok) {
		die(`配音服务不可用（${vs.url}）：${vs.error}\n请先启动 VoiceStudio。`);
	}
	const targets = cfg.lines.filter((l) => !only || l.id === only);
	if (!targets.length) {
		die(only ? `voice.json 里没有台词 ${only}` : 'voice.json 里还没有台词');
	}
	const results = [];
	for (const line of targets) {
		const payload = {
			text: line.text,
			voice: resolveLineVoice(cfg, line),
			speed: resolveLineSpeed(cfg, line),
			instruct: line.instruct,
			language: line.language,
			seed: line.seed,
		};
		emit({type: 'tts', id: line.id, status: 'start'});
		try {
			const r = await voice.synthLine(project, {id: line.id, ...payload}, {force});
			results.push({id: line.id, ...r, voice: payload.voice});
			emit({type: 'tts', id: line.id, status: 'done', durationSec: r.durationSec, cached: r.cached});
		} catch (err) {
			results.push({id: line.id, error: String(err?.message ?? err)});
			emit({type: 'tts', id: line.id, status: 'error', error: String(err?.message ?? err)});
		}
	}
	const {manifest, missing} = buildManifest(project);
	const failed = results.filter((r) => r.error);
	const text = [
		`配音完成：成功 ${results.length - failed.length}/${results.length}`,
		...results.map((r) =>
			r.error
				? `- ${r.id} 失败：${r.error}`
				: `- ${r.id}  ${r.durationSec}s  音色 ${r.voice}${r.cached ? '（复用缓存）' : ''}`,
		),
		`时间轴已更新：全片 ${manifest.totalFrames} 帧 / ${(manifest.totalFrames / manifest.fps).toFixed(2)}s`,
		missing.length ? `仍缺少配音：${missing.join(', ')}` : '',
	]
		.filter(Boolean)
		.join('\n');
	out({results, manifest, missing}, text);
	if (failed.length) {
		process.exitCode = 1;
	}
};

const cmdCheck = () => {
	const r = typecheck(project);
	out(r, r.text);
	if (!r.ok) {
		process.exitCode = 1;
	}
};

const cmdDuration = () => {
	const {manifest, config} = buildManifest(project, {write: false});
	const text = [
		`总时长：${manifest.totalFrames} 帧 / ${(manifest.totalFrames / manifest.fps).toFixed(2)}s @ ${manifest.fps}fps`,
		...manifest.lines.map(
			(l) => `- ${l.id}  ${l.startFrame}~${l.endFrame}  ${l.text}`,
		),
	].join('\n');
	out({manifest, config}, text);
};

const cmdSheet = async () => {
	const n = Number(flag('n', 8));
	const framesArg = flag('frames');
	const frames = framesArg
		? String(framesArg)
				.split(',')
				.map((s) => Number(s.trim()))
				.filter((v) => Number.isFinite(v))
		: null;
	const outFile = flag('out') ? path.resolve(String(flag('out'))) : undefined;
	emit({type: 'stage', stage: 'bundle'});
	const r = await render.renderSheet(project, {
		n,
		frames,
		out: outFile,
		onProgress: (p) => emit({type: 'progress', stage: 'sheet', pct: Math.round(p * 100)}),
	});
	out(
		r,
		`联系表已生成：${r.outFile}\n共 ${r.frames.length} 帧（${r.frames.join(', ')}），全片 ${r.durationInFrames} 帧 @ ${r.fps}fps`,
	);
};

const cmdStill = async () => {
	const frame = Number(flag('frame', 0));
	const outFile = flag('out')
		? path.resolve(String(flag('out')))
		: path.join(project, '.mandong', 'shots', `still-${frame}.jpg`);
	await render.renderStillAt(project, frame, outFile);
	out({outFile, frame}, `静帧已渲染：${outFile}`);
};

const cmdRender = async () => {
	const outFile = flag('out')
		? path.resolve(String(flag('out')))
		: path.join(project, 'out', 'video.mp4');
	const scale = Number(flag('scale', 1));
	emit({type: 'stage', stage: 'bundle'});
	const r = await render.renderVideo(project, {
		out: outFile,
		scale,
		onProgress: (p) => emit({type: 'progress', stage: 'render', pct: p.pct}),
	});
	emit({type: 'done', outFile: r.outFile});
	out(
		r,
		`成片已渲染：${r.outFile}\n${r.width}x${r.height} @ ${r.fps}fps，${r.durationInFrames} 帧，${(
			r.bytes / 1048576
		).toFixed(2)} MB`,
	);
};

const cmdCompile = async () => {
	const outFile = flag('out')
		? path.resolve(String(flag('out')))
		: path.join(project, '.mandong', 'preview.js');
	const r = await compilePreview(project, outFile);
	out(r, `预览模块已编译：${r.outFile}（${r.bytes} 字节）`);
};

const cmdAssets = async () => {
	const assets = await analyzeProject(project, {force: argv.includes('--force')});
	const sheet = flag('sheet')
		? await buildContactSheet(
				project,
				assets,
				path.resolve(String(flag('sheet'))),
			)
		: null;
	out({assets, sheet}, () => describeAssets(assets) + (sheet ? `\n联系表：${sheet}` : ''));
};

const cmdVoices = async () => {
	const [vs, profiles, engines] = await Promise.all([
		voice.health(),
		voice.listProfiles(),
		voice.listEngines(),
	]);
	out({voiceStudio: vs, profiles, engines}, () =>
		[
			`VoiceStudio: ${vs.ok ? `在线 ${vs.version ?? ''} ${vs.device ?? ''}` : `不可用 ${vs.error}`} (${vs.url})`,
			`当前引擎：${engines.active ?? '未知'}`,
			'音色：',
			...profiles.map((p) => `- ${p.id}  ${p.name}  (${p.language ?? '-'})`),
		].join('\n'),
	);
};

const cmdInit = async () => {
	const dir = flag('dir') ? path.resolve(String(flag('dir'))) : project;
	const name = flag('name') ? String(flag('name')) : '未命名工程';
	createProject(dir, {name, mjPath: path.join(toolsDir, 'mj.mjs')});
	out({dir}, `工程已创建：${dir}`);
};

const cmdDoctor = async () => {
	const vs = await voice.health();
	const report = {
		node: process.version,
		appRoot,
		project,
		remotion: exists(path.join(appNodeModules, 'remotion')),
		sdk: exists(path.join(appNodeModules, '@mandong', 'sdk')),
		voiceStudio: vs,
	};
	out(report, () =>
		[
			`node ${report.node}`,
			`appRoot ${appRoot}`,
			`remotion ${report.remotion ? 'ok' : '缺失'}`,
			`@mandong/sdk ${report.sdk ? 'ok' : '缺失（先 npm run build:sdk）'}`,
			`VoiceStudio ${vs.ok ? `在线 ${vs.version ?? ''}` : `不可用：${vs.error}`}`,
		].join('\n'),
	);
};

const main = async () => {
	switch (cmd) {
		case 'info':
			return cmdInfo();
		case 'tts':
			return cmdTts();
		case 'check':
			return cmdCheck();
		case 'duration':
			return cmdDuration();
		case 'sheet':
			return cmdSheet();
		case 'still':
			return cmdStill();
		case 'render':
			return cmdRender();
		case 'compile':
			return cmdCompile();
		case 'assets':
			return cmdAssets();
		case 'voices':
			return cmdVoices();
		case 'init':
			return cmdInit();
		case 'doctor':
			return cmdDoctor();
		case 'link-runtime': {
			const dir = flag('dir') ? path.resolve(String(flag('dir'))) : project;
			const link = linkNodeModules(dir);
			return out({link}, `已联接：${link}`);
		}
		default:
			process.stdout.write(
				`mj —— 漫动 Studio 命令行

用法：mj <命令> [--project 工程目录] [--json]

  info                    素材分析 + 音色 + 台词时间轴
  tts [--line l3] [--force]   生成配音并更新时间轴
  check                   类型检查
  duration                总时长与每句起止帧
  sheet [--n 8] [--frames 30,120] [--out 文件]   抽帧联系表
  still --frame 120       渲染单帧
  render [--out 文件] [--scale 1]   渲染成片
  compile [--out 文件]    编译预览模块
  assets [--sheet 文件]   只做素材分析
  voices                  列出可用音色
  init --dir 目录 --name 名称   新建工程
  doctor                  环境自检
`,
			);
			return undefined;
	}
};

main().catch((err) => {
	process.stderr.write(`[mj] ${err?.stack ?? err}\n`);
	process.exit(1);
});
