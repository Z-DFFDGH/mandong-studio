// 开源软件声明数据：界面「开源声明」页与根目录 THIRD_PARTY_NOTICES.md 的内容来源
export interface ThirdPartyItem {
	name: string;
	version?: string;
	license: string;
	purpose: string;
	url?: string;
}

export interface ThirdPartyGroup {
	title: string;
	note?: string;
	items: ThirdPartyItem[];
}

export const APP_INFO = {
	name: '漫动 Studio',
	englishName: 'Mandong Studio',
	license: 'MIT',
	description:
		'立绘平移动态漫 Web Coding 工作室：用自然语言描述想法，由 AI Agent 编写 Remotion 代码，自动完成台词、配音、镜头编排与成片渲染。',
};

export const THIRD_PARTY_GROUPS: ThirdPartyGroup[] = [
	{
		title: '桌面外壳与界面',
		items: [
			{name: 'Electron', version: '33.x', license: 'MIT', purpose: '桌面应用外壳', url: 'https://github.com/electron/electron'},
			{name: 'React / React DOM', version: '18.3.1', license: 'MIT', purpose: '界面框架', url: 'https://github.com/facebook/react'},
			{name: 'Vite', version: '5.x', license: 'MIT', purpose: '前端构建工具', url: 'https://github.com/vitejs/vite'},
			{name: 'CodeMirror 6', version: '6.x', license: 'MIT', purpose: '代码编辑器', url: 'https://github.com/codemirror/dev'},
		],
	},
	{
		title: '视频渲染',
		note: 'Remotion 采用其自有许可：个人、非营利组织及 3 人以下的公司可免费使用；更大规模的公司商用需购买 Remotion 商业许可。',
		items: [
			{
				name: 'Remotion（remotion、@remotion/bundler、@remotion/renderer、@remotion/player）',
				version: '4.0.553',
				license: 'Remotion License',
				purpose: '用 React 代码编排画面并渲染成 MP4',
				url: 'https://www.remotion.dev/license',
			},
		],
	},
	{
		title: '本地服务与工具链',
		items: [
			{name: 'Express', version: '4.x', license: 'MIT', purpose: '本地后端 HTTP 服务', url: 'https://github.com/expressjs/express'},
			{name: 'cors', version: '2.x', license: 'MIT', purpose: '跨域中间件', url: 'https://github.com/expressjs/cors'},
			{name: 'multer', version: '1.4.x', license: 'MIT', purpose: '素材文件上传', url: 'https://github.com/expressjs/multer'},
			{name: 'esbuild', version: '0.24.x', license: 'MIT', purpose: '把工程代码编译成预览模块', url: 'https://github.com/evanw/esbuild'},
			{name: 'sharp', version: '0.33.x', license: 'Apache-2.0', purpose: '图片分析、缩略图与联系表', url: 'https://github.com/lovell/sharp'},
			{name: 'TypeScript', version: '5.6.x', license: 'Apache-2.0', purpose: '工程代码类型检查', url: 'https://github.com/microsoft/TypeScript'},
			{name: 'electron-builder', version: '25.x', license: 'MIT', purpose: '打包 Windows 安装程序', url: 'https://github.com/electron-userland/electron-builder'},
		],
	},
	{
		title: '配音引擎（独立进程，通过本地 HTTP API 调用）',
		note: 'VoiceStudio 以 AGPL-3.0 协议开源。漫动 Studio 并未把它的代码或程序打包进安装包，而是调用你本机已安装的 VoiceStudio 本地服务（默认 127.0.0.1:3900）。如需在闭源或商业产品中分发 VoiceStudio 本身，请遵守 AGPL-3.0 或联系其作者获取商业授权。',
		items: [
			{
				name: 'VoiceStudio（OmniVoice）',
				version: '0.5.6',
				license: 'AGPL-3.0-only',
				purpose: '本地语音克隆与配音引擎（台词合成、音色管理）',
				url: 'https://github.com/debpalash/VoiceStudio',
			},
			{
				name: 'OmniVoice TTS 模型',
				license: 'Apache-2.0',
				purpose: 'VoiceStudio 内置的多语言语音合成模型',
				url: 'https://github.com/debpalash/VoiceStudio',
			},
			{name: 'PyTorch', license: 'BSD-3-Clause', purpose: '语音模型的推理运行时（VoiceStudio 依赖）', url: 'https://github.com/pytorch/pytorch'},
			{name: 'FastAPI / Uvicorn', license: 'MIT / BSD-3-Clause', purpose: 'VoiceStudio 本地服务框架（VoiceStudio 依赖）', url: 'https://github.com/fastapi/fastapi'},
		],
	},
	{
		title: 'AI 模型调用',
		note: 'Agent 通过本机安装的 Codex CLI 调用大模型。模型服务由你自己配置（如 DeepSeek、OpenAI 或任意 OpenAI 兼容接口），费用与数据政策以对应服务商为准。',
		items: [
			{
				name: 'Codex CLI',
				license: 'Apache-2.0',
				purpose: '驱动 Agent 写代码、执行命令的本机命令行工具（需用户自行安装）',
				url: 'https://github.com/openai/codex',
			},
		],
	},
];

export const DISCLAIMER =
	'以上组件仅列出漫动 Studio 直接依赖或调用的主要开源软件。各组件的版权与许可归其各自作者所有，完整条款请以对应项目的 LICENSE 文件为准。';
