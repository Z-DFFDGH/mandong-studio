// 用 TypeScript 编译器 API 对工程 src/ 做类型检查
import path from 'node:path';
import {createRequire} from 'node:module';
import {appNodeModules, walk} from './paths.mjs';

const require = createRequire(import.meta.url);
const ts = require(path.join(appNodeModules, 'typescript'));

export const typecheck = (project) => {
	const srcDir = path.join(project, 'src');
	const files = walk(srcDir, (f) => /\.(ts|tsx)$/.test(f));
	if (!files.length) {
		return {ok: true, errors: [], text: '（src 下没有文件）'};
	}
	const options = {
		target: ts.ScriptTarget.ES2020,
		module: ts.ModuleKind.ESNext,
		moduleResolution: ts.ModuleResolutionKind.Bundler,
		jsx: ts.JsxEmit.ReactJSX,
		strict: true,
		noEmit: true,
		skipLibCheck: true,
		esModuleInterop: true,
		allowSyntheticDefaultImports: true,
		resolveJsonModule: true,
		forceConsistentCasingInFileNames: true,
		types: [],
		lib: ['lib.es2020.d.ts', 'lib.dom.d.ts'],
	};
	const program = ts.createProgram(files, options);
	const diags = ts
		.getPreEmitDiagnostics(program)
		.filter((d) => d.category === ts.DiagnosticCategory.Error);

	const errors = diags.map((d) => {
		const msg = ts.flattenDiagnosticMessageText(d.messageText, '\n');
		if (d.file && d.start !== undefined) {
			const {line, character} = d.file.getLineAndCharacterOfPosition(d.start);
			return {
				file: path.relative(project, d.file.fileName).split(path.sep).join('/'),
				line: line + 1,
				column: character + 1,
				code: d.code,
				message: msg,
			};
		}
		return {file: '(global)', line: 0, column: 0, code: d.code, message: msg};
	});

	const text = errors.length
		? errors
				.slice(0, 40)
				.map((e) => `${e.file}(${e.line},${e.column}): TS${e.code}: ${e.message}`)
				.join('\n') + (errors.length > 40 ? `\n… 还有 ${errors.length - 40} 条` : '')
		: '类型检查通过，没有错误。';

	return {ok: errors.length === 0, errors, text};
};
