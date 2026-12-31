# 漫动 Studio（Mandong Studio）

> 立绘平移动态漫的 **Web Coding 工作室**：用自然语言说出你的想法，AI Agent 自己看素材、写 Remotion 代码、配音、编排镜头动画，最后渲染成片。

漫动 Studio 是一个 Windows 桌面软件（Electron）。它不是剪辑软件里的时间线拖拽，而是「说需求 → Agent 写代码 → 实时预览 → 渲染 MP4」的工作流，专为「背景图 + 透明底立绘 + 镜头推拉平移 + 字幕 + 配音 + 气泡抖动等特效」这类立绘动态漫设计。

## 功能

- **对话式创作**：在「对话」里描述想要的画面，Agent 会读工程规范、看素材分析结果、写台词与场景代码，并自己抽帧自检；过程以工具记录（如「mj sheet · 抽帧自检」）实时展示，可随时停止。
- **全新 0.5.0 界面**：极光渐变背景 + 毛玻璃（backdrop-filter）卡片 + 弹簧曲线动效（按钮扫光、页签滑动指示器、消息上浮、卡片悬浮提亮），支持系统「减弱动态效果」偏好自动降级。
- **实时预览**：右侧 16:9 舞台由 Remotion Player 实时渲染，改代码或 Agent 完成后自动刷新。
- **素材管理**：拖拽上传背景图、透明底立绘、道具、音效、BGM，自动分析尺寸、透明通道、主体位置，供 Agent 编排使用。
- **配音 · 渲染**：内置托管开源配音引擎 [VoiceStudio](https://github.com/debpalash/VoiceStudio)（无窗口、随软件启动），支持多角色、每角色独立音色、**上传原音频克隆音色（复刻音色）**、单句试听与重配；台词时长自动驱动时间轴；一键渲染 MP4 并播放成片。
- **代码模式**：内置 CodeMirror 编辑器，可直接改 `src/Main.tsx`、`src/Root.tsx`、`voice.json`，保存时自动类型检查并刷新预览。
- **设置**：统一管理 AI Agent 的模型 / API、配音引擎连接与 VoiceStudio 原版设置（性能档位、计算设备、模型下载源等），以及开源软件声明。
- **动效 SDK（@mandong/sdk）**：`Stage` / `Camera` / `Shot` / `Backdrop` / `Sprite`（走路、入场、待机呼吸）/ `Subtitle` / `Bubble` / `Title` / `Fx` / `VoiceTrack` / `Bgm` / `Sfx`，全部用 React 组件描述。

## 环境要求

| 依赖 | 说明 |
| --- | --- |
| Windows 10/11 x64 | 安装包面向 Windows 打包 |
| [Codex CLI](https://github.com/openai/codex) | Agent 的执行内核。软件默认会查找 `~/.codex/.sandbox-bin/codex.exe` 或 PATH 里的 `codex`，也可在设置里指定路径 |
| 模型 API | 默认沿用 `~/.codex/config.toml` 的配置（例如 DeepSeek），也可以在软件「设置 → AI Agent」里单独指定 Base URL / API Key / 模型 |
| [VoiceStudio](https://github.com/debpalash/VoiceStudio) | 配音引擎。软件会自动查找 `%APPDATA%\VoiceStudio\runtime\project` 并启动其 Python 后端（无窗口）；找不到时回退到 `VoiceStudio.exe`。可在「设置 → 配音引擎 → 配音运行环境」一键把运行环境复制到漫动自己的数据目录，之后卸载 VoiceStudio 也不影响配音 |
| Chrome 或 Edge | 渲染成片时使用本机浏览器，不需要额外下载 |

## 快速开始

### 使用安装包

下载 `release/MandongStudio-<version>-setup.exe`，双击安装即可（可选安装目录，会创建桌面快捷方式）。

### 从源码运行

```bash
npm install          # 安装依赖（会顺带构建 @mandong/sdk）
npm run build        # 构建 SDK、Electron 主进程与前端
npx electron .       # 启动开发版（注意去掉环境变量 ELECTRON_RUN_AS_NODE）
```

打包 Windows 安装程序：

```bash
npm run dist
```

> 若下载 Electron / electron-builder 二进制较慢，可先设置镜像：
> `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`
> `ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/`

## 设置说明

点击左下角「设置」：

1. **AI Agent · 模型与 API**
   - 「沿用本机 Codex 配置」：使用 `~/.codex/config.toml` 里已经配好的模型与 API（默认）。
   - 「使用自定义 API」：只对漫动 Studio 生效，不改动 `~/.codex`。提供 DeepSeek / OpenAI / 自定义预设，可填 Base URL、模型、API Key、推理强度、接口协议，并支持「测试连接」与拉取可用模型。
   - 配置保存在数据目录的 `settings.json`，API Key 只存在本机。
2. **配音引擎 · VoiceStudio**
   - 运行环境：显示当前用的是 VoiceStudio 的运行环境还是漫动自己的独立副本，可一键「复制到漫动目录（独立运行）」（约 9.5 GB，只读复制，不改动 VoiceStudio），复制完成后卸载或删除 VoiceStudio 都不影响配音。复制时会自动把虚拟环境的 Python 启动器换成不写死路径的 CPython 启动器（旧副本在软件启动时也会自动修复），并校验解释器确实解析到漫动自己的目录；配音模型缓存与音色数据位于 `%LOCALAPPDATA%\OmniVoice`、`%APPDATA%\OmniVoice`，同样不在 VoiceStudio 目录下。
   - 连接设置：服务地址（默认 `http://127.0.0.1:3900`）、可选 API Key、是否随软件自动启动、VoiceStudio 运行目录 / exe 路径（留空自动查找）。
   - VoiceStudio 设置：性能档位（fast / balanced / quality / max）、计算设备（auto / cuda / cpu 等）、模型下载源（Hugging Face 官方 / hf-mirror / 自动 / 自定义）、HuggingFace Token、历史生成保留条数，以及「重启引擎」。
3. **开源声明**：第三方组件、许可证与特别说明（Remotion License、VoiceStudio AGPL-3.0 等）。

## 目录结构

```
mandong-studio/
├─ electron/
│  ├─ main.cjs             # Electron 主进程（单实例、启动后端、日志）
│  ├─ preload.cjs          # 渲染进程桥接
│  └─ server/
│     ├─ index.mjs         # 本地后端：项目 / 素材 / 代码 / 配音 / 渲染 / 设置
│     ├─ agent.mjs         # codex exec 封装与事件规整
│     ├─ voiceStudio.mjs   # 配音引擎托管（启动 VoiceStudio 后端 / 回退 exe）
│     ├─ voiceRuntime.mjs  # 配音运行环境独立化（复制到漫动数据目录并修正路径）
│     └─ settings.mjs      # 应用设置读写、~/.codex 配置读取
├─ sdk/                    # @mandong/sdk 动效组件库（Remotion 组件）
├─ tools/
│  ├─ mj.mjs               # 命令行工具（info / tts / check / sheet / still / render …）
│  └─ lib/                 # 素材分析、时间轴、编译、渲染、配音客户端
├─ templates/project/      # 新建工程模板与 AGENTS.md（Agent 工作规范）
├─ src/                    # React 前端（对话 / 素材 / 配音 / 代码 / 设置 / 预览）
└─ scripts/                # 构建脚本
```

## 数据目录

- 工程、素材、成片、对话记录与设置都保存在 `%APPDATA%\mandong-studio`（可用环境变量 `MANDONG_DATA_DIR` 覆盖）。
- 每个工程目录下有 `src/`（场景代码）、`voice.json`（台词与角色）、`public/`（素材）、`.mandong/`（分析结果、对话历史、抽帧自检图、预览编译产物）、`out/video.mp4`（成片）。

## 开源许可

- 漫动 Studio 自身代码以 [MIT](LICENSE) 协议开源。
- 第三方组件许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)，软件内「设置 → 开源声明」也有同样的内容。
- 特别提示：**Remotion** 采用其自有许可（个人及小团队免费，大型公司商用需购买许可）；**VoiceStudio** 以 **AGPL-3.0** 开源，漫动 Studio 以独立进程方式通过本地 HTTP 接口调用它，未将其代码打包分发。

## 致谢

感谢 [VoiceStudio](https://github.com/debpalash/VoiceStudio)（OmniVoice）提供本地语音克隆与配音能力，感谢 [Remotion](https://www.remotion.dev/) 让用 React 写视频成为可能，感谢 Electron、React、Vite、CodeMirror、Express、esbuild、sharp 等开源项目。
