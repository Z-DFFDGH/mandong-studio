// 编译 @mandong/sdk 并安装到 node_modules/@mandong/sdk
// 工程的 src/ 代码通过 node_modules 解析到它（打包后由 userData/node_modules 联接指向）
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sdkDir = path.join(root, 'sdk');
const outDir = path.join(root, 'node_modules', '@mandong', 'sdk');

const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
if (!fs.existsSync(tsc)) {
	console.error('[build-sdk] 未找到 typescript，请先 npm install');
	process.exit(1);
}

try {
	execFileSync(process.execPath, [tsc, '-p', path.join(sdkDir, 'tsconfig.json')], {
		cwd: root,
		stdio: 'inherit',
	});
} catch {
	console.error('[build-sdk] SDK 编译失败');
	process.exit(1);
}

fs.rmSync(outDir, {recursive: true, force: true});
fs.mkdirSync(outDir, {recursive: true});
fs.cpSync(path.join(sdkDir, 'dist'), path.join(outDir, 'dist'), {recursive: true});
fs.copyFileSync(
	path.join(sdkDir, 'package.json'),
	path.join(outDir, 'package.json'),
);
console.log('[build-sdk] ok ->', outDir);
