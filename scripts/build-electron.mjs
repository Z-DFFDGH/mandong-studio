// 把 electron 主进程源码复制到 dist/electron（ESM 直接复制，依赖在运行时从 node_modules 解析）
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'electron');
const outDir = path.join(root, 'dist', 'electron');

fs.rmSync(outDir, {recursive: true, force: true});
fs.mkdirSync(outDir, {recursive: true});

const copyDir = (from, to) => {
	fs.mkdirSync(to, {recursive: true});
	for (const entry of fs.readdirSync(from, {withFileTypes: true})) {
		const s = path.join(from, entry.name);
		const d = path.join(to, entry.name);
		if (entry.isDirectory()) copyDir(s, d);
		else fs.copyFileSync(s, d);
	}
};

copyDir(srcDir, outDir);
console.log('[build-electron] 已复制 electron 源码到 dist/electron');

// 修正 package.json 的 main 指向（如果是 ESM 需要 .mjs）
const pkgFile = path.join(root, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
if (pkg.main !== 'dist/electron/main.cjs') {
	pkg.main = 'dist/electron/main.cjs';
	fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
	console.log('[build-electron] 已更新 package.json main ->', pkg.main);
}
