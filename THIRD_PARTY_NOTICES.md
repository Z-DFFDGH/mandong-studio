# 漫动 Studio · 开源软件声明

漫动 Studio（Mandong Studio）以 **MIT** 协议开源。本软件使用了以下优秀的开源软件、模型与服务，感谢它们的作者与社区。

> 各组件的版权与许可归其各自作者所有，完整条款请以对应项目的 LICENSE 文件为准。

## 一、桌面外壳与界面

| 组件 | 版本 | 许可证 | 用途 | 项目主页 |
| --- | --- | --- | --- | --- |
| Electron | 33.x | MIT | 桌面应用外壳 | https://github.com/electron/electron |
| React / React DOM | 18.3.1 | MIT | 界面框架 | https://github.com/facebook/react |
| Vite | 5.x | MIT | 前端构建工具 | https://github.com/vitejs/vite |
| CodeMirror 6 | 6.x | MIT | 代码编辑器 | https://github.com/codemirror/dev |

## 二、视频渲染

| 组件 | 版本 | 许可证 | 用途 | 项目主页 |
| --- | --- | --- | --- | --- |
| Remotion（remotion、@remotion/bundler、@remotion/renderer、@remotion/player） | 4.0.553 | Remotion License | 用 React 代码编排画面并渲染成 MP4 | https://www.remotion.dev/license |

**关于 Remotion 的许可**：Remotion 采用其自有许可，个人、非营利组织及 3 人以下的公司可免费使用；更大规模的公司商用需购买 Remotion 商业许可。如果你要用漫动 Studio 制作商业作品，请先确认符合 Remotion 的许可条款。

## 三、本地服务与工具链

| 组件 | 版本 | 许可证 | 用途 | 项目主页 |
| --- | --- | --- | --- | --- |
| Express | 4.x | MIT | 本地后端 HTTP 服务 | https://github.com/expressjs/express |
| cors | 2.x | MIT | 跨域中间件 | https://github.com/expressjs/cors |
| multer | 1.4.x | MIT | 素材文件上传 | https://github.com/expressjs/multer |
| esbuild | 0.24.x | MIT | 把工程代码编译成预览模块 | https://github.com/evanw/esbuild |
| sharp | 0.33.x | Apache-2.0 | 图片分析、缩略图与联系表 | https://github.com/lovell/sharp |
| TypeScript | 5.6.x | Apache-2.0 | 工程代码类型检查 | https://github.com/microsoft/TypeScript |
| electron-builder | 25.x | MIT | 打包 Windows 安装程序 | https://github.com/electron-userland/electron-builder |

## 四、配音引擎（独立进程，通过本地 HTTP API 调用）

| 组件 | 版本 | 许可证 | 用途 | 项目主页 |
| --- | --- | --- | --- | --- |
| VoiceStudio（OmniVoice） | 0.5.6 | AGPL-3.0-only | 本地语音克隆与配音引擎（台词合成、音色管理） | https://github.com/debpalash/VoiceStudio |
| OmniVoice TTS 模型 | — | Apache-2.0 | VoiceStudio 内置的多语言语音合成模型 | https://github.com/debpalash/VoiceStudio |
| PyTorch | — | BSD-3-Clause | 语音模型的推理运行时（VoiceStudio 依赖） | https://github.com/pytorch/pytorch |
| FastAPI / Uvicorn | — | MIT / BSD-3-Clause | VoiceStudio 本地服务框架（VoiceStudio 依赖） | https://github.com/fastapi/fastapi |

**关于 VoiceStudio 的许可（AGPL-3.0）**：

- VoiceStudio 以 **GNU Affero General Public License v3** 开源。
- 本定制版漫动 Studio **已将 VoiceStudio 后端（Python 运行环境 + `omnivoice` 引擎，不含模型权重）随安装包内置分发**（位于安装目录 `resources/voicestudio-runtime.7z`，首次使用时解压部署到本机数据目录）。依据 AGPL-3.0 的传染性要求，**分发本软件即视为以 AGPL-3.0 提供漫动 Studio 自身的全部源码**，任何取得本软件的人均可按 AGPL-3.0 获取、修改与再分发。
- VoiceStudio 的官方商业授权（可免除 AGPL 义务闭源使用）可联系其作者获取（见其项目页）。
- **配音模型权重不在本安装包内**：默认 OmniVoice 权重首次合成时从用户配置的镜像源（默认 hf-mirror.com）下载，其许可以模型发布页为准（默认权重为 CC-BY-NC，仅限非商业用途）；商业分发需自行替换为可商用模型。

## 五、AI 模型调用

| 组件 | 许可证 | 用途 | 项目主页 |
| --- | --- | --- | --- |
| Codex CLI | Apache-2.0 | 驱动 Agent 写代码、执行命令的本机命令行工具（已随安装包内置，位于 `resources/app/tools/codex`，也可在设置里改用本机版本） | https://github.com/openai/codex |

**关于大模型 API**：漫动 Studio 本身不提供、不代理任何大模型服务。Agent 通过内置的 Codex CLI 调用你在设置中配置的模型服务（例如 DeepSeek、OpenAI 或任意 OpenAI 兼容接口），API Key 只保存在你本机的 `settings.json` 中，费用与数据政策以对应服务商为准。

**关于云端配音**：漫动 Studio 支持在本地配音引擎（VoiceStudio）不可用时，改用你自行配置的云端 TTS 服务（OpenAI 兼容 `/audio/speech` 接口，如硅基流动、OpenAI）。软件不内置、不代理任何云端配音服务，API Key 只保存在你本机，费用与数据政策以对应服务商为准。

## 六、字体与素材

软件界面不内置任何第三方字体文件，使用操作系统自带字体渲染。软件不附带任何图片、音频或视频素材，工程素材由用户自行提供。
