// 把工程 src/Main.tsx 编译成浏览器可直接 import 的 ESM 模块（预览用）
// react / remotion / @mandong/sdk 不打包进产物，而是从 window.__MD_RUNTIME__ 取，
// 保证和界面里的 @remotion/player 共用同一份实例。
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {appNodeModules} from './paths.mjs';

const require = createRequire(import.meta.url);
const esbuild = require(path.join(appNodeModules, 'esbuild'));

export const RUNTIME_PACKAGES = [
	'react',
	'react/jsx-runtime',
	'react/jsx-dev-runtime',
	'react-dom',
	'react-dom/client',
	'remotion',
	'@mandong/sdk',
];

const runtimePlugin = {
	name: 'md-runtime',
	setup(build) {
		build.onResolve({filter: /.*/}, (args) => {
			if (RUNTIME_PACKAGES.includes(args.path)) {
				return {path: args.path, namespace: 'md-runtime'};
			}
			return null;
		});
		build.onLoad({filter: /.*/, namespace: 'md-runtime'}, (args) => ({
			contents: `module.exports = window.__MD_RUNTIME__[${JSON.stringify(args.path)}];`,
			loader: 'js',
			resolveDir: process.cwd(),
		}));
	},
};

export const compilePreview = async (project, outFile) => {
	const entry = path.join(project, 'src', 'Main.tsx');
	if (!fs.existsSync(entry)) {
		throw new Error('缺少 src/Main.tsx');
	}
	fs.mkdirSync(path.dirname(outFile), {recursive: true});
	const result = await esbuild.build({
		entryPoints: [entry],
		bundle: true,
		format: 'esm',
		platform: 'browser',
		target: 'es2020',
		outfile: outFile,
		write: true,
		jsx: 'automatic',
		loader: {'.ts': 'ts', '.tsx': 'tsx', '.json': 'json'},
		plugins: [runtimePlugin],
		logLevel: 'silent',
		define: {'process.env.NODE_ENV': '"production"'},
		absWorkingDir: project,
	});
	const warnings = (result.warnings ?? []).map((w) => w.text);
	return {outFile, bytes: fs.statSync(outFile).size, warnings};
};
