import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const toolsDir = path.dirname(fileURLToPath(import.meta.url));
export const appRoot = path.resolve(toolsDir, '..', '..');
export const appNodeModules = path.join(appRoot, 'node_modules');
export const templatesDir = path.join(appRoot, 'templates');

/** 工程目录：优先 --project 参数，其次 MJ_PROJECT 环境变量，最后当前目录 */
export const resolveProject = (argv = []) => {
	const i = argv.indexOf('--project');
	if (i >= 0 && argv[i + 1]) {
		return path.resolve(argv[i + 1]);
	}
	if (process.env.MJ_PROJECT) {
		return path.resolve(process.env.MJ_PROJECT);
	}
	return process.cwd();
};

export const pj = (project, ...rest) => path.join(project, ...rest);

export const readJson = (file, fallback = null) => {
	try {
		return JSON.parse(fs.readFileSync(file, 'utf8'));
	} catch {
		return fallback;
	}
};

export const writeJson = (file, data) => {
	fs.mkdirSync(path.dirname(file), {recursive: true});
	fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
};

export const ensureDir = (dir) => {
	fs.mkdirSync(dir, {recursive: true});
	return dir;
};

export const exists = (p) => fs.existsSync(p);

export const walk = (dir, filter = () => true, out = []) => {
	if (!fs.existsSync(dir)) {
		return out;
	}
	for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			walk(full, filter, out);
		} else if (filter(full)) {
			out.push(full);
		}
	}
	return out;
};

export const rel = (project, file) =>
	path.relative(project, file).split(path.sep).join('/');

export const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
export const AUDIO_EXT = new Set(['.wav', '.mp3', '.ogg', '.m4a', '.aac', '.flac']);
export const VIDEO_EXT = new Set(['.mp4', '.mov', '.webm', '.mkv']);
