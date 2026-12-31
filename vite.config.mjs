import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
	plugins: [react()],
	root: path.resolve(__dirname, 'src'),
	base: './',
	resolve: {
		alias: {
			// 前端预览直接引用 SDK 源码（TSX），保证是 ESM 且能注入 window
			'@mandong/sdk': path.resolve(__dirname, 'sdk', 'src', 'index.ts'),
		},
	},
	server: {
		port: 5173,
		strictPort: false,
	},
	build: {
		outDir: path.resolve(__dirname, 'dist', 'renderer'),
		emptyOutDir: true,
	},
});
