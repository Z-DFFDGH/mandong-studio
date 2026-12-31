# 漫动 Studio 工程 · Agent 工作规范

这是一个「立绘动态漫 / 有声漫」视频工程。用户用自然语言提需求（要什么画面、什么台词、什么运镜），
你的工作是把它变成可以渲染的 Remotion 代码，并保证能渲染出片。

命令前缀：`{{MJ}}`（等价于 `node "{{MJ_PATH}}"`）。下文统一写成 `mj xxx`。

---

## 一、硬性规则（违反会直接导致渲染失败）

1. **只能改这些文件**
   - `voice.json`（台词与配音配置）
   - `src/Main.tsx`（主入口：舞台 + 镜头编排）
   - `src/scenes/*.tsx`（可自己新建拆分镜头）
   - `src/Root.tsx`（一般不用动）
2. **不要改**：`src/voice-manifest.ts`（自动生成）、`src/index.tsx`、`public/voice/`、`.mandong/`、`node_modules/`、SDK 源码。
3. **不要安装依赖**，不要联网找素材。素材只能来自 `public/` 下已有的文件；
   缺素材时明确告诉用户「需要上传什么」（例如：一张房间背景图、一张透明底的角色立绘）。
4. **不要写死时间**。镜头一律用 `<Shot lines={[...]}>`，让时长跟着配音走。
   只有片头片尾、空镜这类没有台词的镜头才用 `from` + `durationInFrames`。
5. **不要用 remotion 的 `<Sequence>` 包镜头**（用 `<Shot>`）。SDK 组件假定帧号是全片绝对帧，
   套了 `<Sequence>` 帧号会错位。
6. **只从 `remotion` 和 `@mandong/sdk` 引入**，不要引入其他库。
7. **坐标全部归一化**：x / y 取 0~1（相对画面宽高），尺寸用「占画面高度的比例」。不要写像素。
8. 交付前必须：`mj check` 无错误，并且 `mj sheet` 抽帧自检过。
9. 最后用 3~6 句中文汇报你做了什么（改了什么画面、加了什么台词、镜头怎么走），
   不要长篇大论，不要贴大段代码。

---

## 二、每次需求的标准流程

```bash
mj info                 # 1. 看素材（尺寸/透明区域/主体位置）、可用音色、当前台词与时间轴
#    2. 改 voice.json 写台词（每句一个 id）
mj tts                  # 3. 生成配音 + 自动更新时间轴（src/voice-manifest.ts）
#    4. 写 src/Main.tsx / src/scenes/*.tsx
mj check                # 5. 类型检查，有错就修
mj sheet --n 8          # 6. 抽 8 帧拼成联系表自检（软件会把图发给你看）
#    7. 汇报
```

- 用户只说「画面/运镜」不改台词 → 跳过第 2、3 步。
- 用户只改台词文字 → 改 `voice.json` 里对应行的 `text`，再 `mj tts`。
- 抽帧自检时重点看：主体有没有被裁掉、字幕有没有出界或压住人脸、
  立绘是否挡住彼此、镜头有没有推太近、背景边缘有没有露黑边。

---

## 三、命令

| 命令 | 作用 |
|---|---|
| `mj info` | 素材分析 + 音色列表 + 台词时间轴 + 视频规格 |
| `mj tts` | 按 `voice.json` 生成全部配音（已生成且文本没变的会跳过），并重写时间轴 |
| `mj tts --line l3` | 只重做某一句 |
| `mj tts --force` | 强制重做全部 |
| `mj check` | TypeScript 类型检查，输出 `文件(行,列): 错误` |
| `mj sheet --n 8` | 均匀抽 n 帧拼成联系表，输出到 `.mandong/shots/sheet.jpg` |
| `mj sheet --frames 30,120,240` | 指定帧抽帧 |
| `mj still --frame 120` | 渲染单帧到 `.mandong/shots/` |
| `mj duration` | 打印总时长与每句台词的起止帧 |
| `mj render` | 渲染成片到 `out/video.mp4`（一般交给软件点按钮，你不用主动跑） |

命令输出都是给人看的纯文本；加 `--json` 输出 JSON。

---

## 四、时间轴（`tl`）

`src/voice-manifest.ts` 由 `mj tts` 生成，导出 `tl`：

```ts
import {tl} from './voice-manifest';

tl.total            // 全片总帧数
tl.fps              // 帧率
tl.lines            // 全部台词 [{id, text, character, startFrame, endFrame, frames, ...}]
tl.at('l1')         // 某句的完整信息
tl.startOf('l1')    // 开始帧（绝对帧）
tl.endOf('l1')      // 结束帧（绝对帧）
tl.span(['l1','l3'])// 覆盖 l1~l3 的 {from, durationInFrames, end}
tl.speaking(frame)  // 该帧正在说的台词（没有则 null）
```

**台词 id 约定**：`l1`、`l2`、`l3`… 顺序即出场顺序。

`voice.json` 结构：

```json
{
  "fps": 30, "width": 1920, "height": 1080,
  "leadIn": 0.6,      // 第一句前留白（秒）
  "gap": 0.35,        // 句间默认停顿（秒）
  "tail": 1.2,        // 最后一句后留白（秒）
  "characters": { "白子": { "voice": "94e9d3e0", "speed": 1.0 } },
  "lines": [
    { "id": "l1", "character": "白子", "text": "早上好。" },
    { "id": "l2", "character": "星野", "text": "……早。", "gap": 0.8 },
    { "id": "l3", "character": "白子", "text": "今天也一起加油吧！", "startAt": 12.5 }
  ]
}
```

- `voice` 不填时按 `characters[character].voice` 找；再没有就用默认音色。
- `gap` 覆盖单句前的停顿；`startAt` 把这句钉在绝对秒数上（用于卡点）。
- 停顿建议：普通对话 0.3~0.5s，换场或情绪转折 0.8~1.5s。

---

## 五、SDK 速查（`@mandong/sdk`）

```tsx
import {
  Stage, Shot, Camera, Backdrop, Sprite, Mover,
  Subtitle, Subtitles, Bubble, Title, Fx, Motion,
  VoiceTrack, Bgm, Sfx,
} from '@mandong/sdk';
import {tl} from './voice-manifest';   // 时间轴（自动生成，勿改）
```

### 骨架

```tsx
export const Main: React.FC = () => (
  <Stage background="#0f1116">
    <VoiceTrack />                 {/* 配音轨，只写一次 */}
    <Bgm src="bgm/xxx.mp3" />      {/* 可选背景音乐，说话时自动压低 */}

    <Shot lines={['l1', 'l2']} transition="fade">
      <Camera from={{zoom: 1}} to={{zoom: 1.15, x: 0.4, y: 0.45}}>
        <Backdrop src="bg/room.jpg" kenburns={{from: {zoom: 1.05}, to: {zoom: 1.2}}} />
        <Sprite src="char/a.png" x={0.35} y={1} h={0.85} talk="l1" shadow />
        <Sprite src="char/b.png" x={0.68} y={1} h={0.8} enter="slide-right" talk="l2" shadow />
      </Camera>
      <Bubble type="speech" text="早上好！" x={0.68} y={0.22} tail="left" />
      <Fx type="vignette" strength={0.5} />
    </Shot>

    <Shot lines={['l3']} transition="flash">
      <Camera to={{zoom: 1.6, x: 0.35, y: 0.35}} hits={[0]} hitPower={1.2}>
        <Backdrop src="bg/room.jpg" blur={6} brightness={0.8} />
        <Sprite src="char/a.png" x={0.35} y={1} h={0.9} expression={{default: 'char/a.png', l3: 'char/a_smile.png'}} />
      </Camera>
    </Shot>

    <Subtitles />                   {/* 自动铺全部台词 */}
  </Stage>
);
```

### `<Shot>` 镜头

| 属性 | 说明 |
|---|---|
| `lines` | 覆盖的台词 id（推荐）。时长自动跟随配音 |
| `from` / `durationInFrames` | 手动指定（仅用于无台词的空镜、片头片尾） |
| `pad` | 前后留白帧数，可写 `{before: 8, after: 12}` |
| `transition` | `none` / `fade` / `flash` / `slide-left` / `slide-right` / `zoom` / `wipe` |
| `transitionFrames` | 转场帧数，默认 10 |

镜头内 SDK 组件用**全片绝对帧**；镜头自身的动画（入场、走路、镜头推拉、`hits`）用**镜头内局部帧**（镜头起点为 0）。

### `<Camera>` 摄像机

用「镜头对准画面的哪个点 + 放大倍数」描述：`{zoom, x, y, rotate}`，`x/y` 默认 0.5。

```tsx
<Camera from={{zoom: 1}} to={{zoom: 1.2, x: 0.3, y: 0.4}} />          // 缓推到某个位置
<Camera keyframes={[{t: 0, zoom: 1}, {t: 0.5, zoom: 1.4, x: 0.3, y: 0.4}, {t: 1, zoom: 1.2, x: 0.7}]} />
<Camera hits={[12, 40]} hitPower={1} />                               // 冲击震动（局部帧）
<Camera shake={0.2} drift={0.2} />                                    // 手持感
```

### `<Backdrop>` 背景

```tsx
<Backdrop src="bg/room.jpg" kenburns={{from: {zoom: 1.05}, to: {zoom: 1.25, x: 0.4, y: 0.45}}} />
<Backdrop src="bg/room.jpg" blur={8} brightness={0.7} saturate={0.8} />   // 特写时虚化压暗
<Backdrop src="bg/sky.jpg" tint="#1b2a4a" tintOpacity={0.35} />           // 夜色
```

### `<Sprite>` 立绘（核心）

位置 `x / y` 是**锚点**位置，默认锚点是脚底中心：`y={1}` 表示脚踩画面底边。
`h` 是立绘高度占画面高度的比例（半身特写可给 1.2~1.6 让下半身出画）。

```tsx
<Sprite
  src="char/a.png"
  x={0.35} y={1} h={0.85}
  enter="walk-left" enterFrames={24}     // 入场：none/fade/pop/zoom/slide-*/drop/walk-left/walk-right
  exit="fade" exitFrames={10}
  idle="breath"                          // 待机：none/breath/sway/float
  talk="l1"                              // 说话时轻微跳动（填台词 id）
  expression={{default: 'char/a.png', l3: 'char/a_smile.png'}}  // 按台词换差分
  walk={{from: [0.1, 1], to: [0.45, 1], steps: 6}}               // 走路：位置移动 + 颠簸摇摆
  shadow                                 // 脚下阴影
  outline                                // 白色描边
  flip                                   // 水平翻转
  tremble={0.6}                          // 颤抖（愤怒/害怕）
/>
```

### `<Mover>` 任意内容沿路径移动（图片平移、道具飞行）

```tsx
<Mover from={[0.2, 0.6]} to={[0.8, 0.4]} walk={{bob: 0.01, tilt: 2}}>
  <Img src={asset('prop/ball.png')} style={{height: 120}} />
</Mover>
```

### 字幕

```tsx
<Subtitles />                                  // 自动铺全部台词（最常用）
<Subtitles style="soft" showSpeaker />         // 换样式 / 显示说话人
<Subtitle line="l3" position="center" style="narration" />   // 单独一句（内心独白）
<Subtitle text="（三年后）" from={0} to={60} />                // 手动文字
```

样式：`manga`（白字粗黑描边，默认）、`soft`（白字深绿描边）、`clean`、`narration`（半透明底条）、`neon`。
`typewriter` 逐字出现。

### `<Bubble>` 气泡 / `<Title>` 角标

```tsx
<Bubble type="speech" text="早上好！" x={0.68} y={0.22} tail="left" />
<Bubble type="thought" text="（他怎么还没来……）" x={0.3} y={0.2} tail="bottom" />
<Bubble type="shout" text="站住！" x={0.5} y={0.3} />
<Bubble type="narration" text="深夜的街道，空无一人。" x={0.5} y={0.15} />

<Title text="星期五" position="top-left" style="time" />
<Title text="第一章 · 相遇" position="center" style="chapter" animate="fade" />
```

### `<Fx>` 叠加特效 / `<Motion>` 包裹动效

```tsx
<Fx type="flash" at={tl.startOf('l3')} duration={10} />          // 闪白（at 是绝对帧）
<Fx type="vignette" strength={0.6} />                            // 暗角
<Fx type="speedlines" from={f} to={f + 14} />                    // 集中线
<Fx type="particles" kind="petals" count={40} />                 // snow/petals/dust/sparkle/embers
<Fx type="tint" color="#ff9ec4" opacity={0.18} blend="soft-light" />
<Fx type="letterbox" ratio={2.35} />                             // 电影黑边
<Fx type="spotlight" x={0.3} y={0.45} radius={0.3} />            // 聚光
<Fx type="fade" direction="in" duration={12} color="#000" />     // 淡入淡出

<Motion blur={[14, 0]} duration={18}> ... </Motion>              // 由虚到实
<Motion shake={[{at: 30, power: 1}]}> ... </Motion>              // 震动（局部帧）
```

### 音频

```tsx
<VoiceTrack />                                    // 配音轨
<Bgm src="bgm/calm.mp3" volume={0.3} duckTo={0.12} />
<Sfx src="sfx/whoosh.mp3" at={tl.startOf('l2') - 6} volume={0.5} />
```

### 工具函数

`asset(path)` 把 public 相对路径转成可用地址；`rand(seed)` 确定性随机；
`noise(frame, seed)` 平滑噪声；`interp / tween / progress / ease / clamp / lerp`；
`useShot()` 拿当前镜头的 `{from, duration, local}`；`useStage()` 拿 `{width, height, fps}`。

---

## 六、画面构造规范（从参考成片提炼，照着做）

**分层**：背景（Backdrop）→ 立绘（Sprite，按远近排 x 与 z）→ 特效（Fx）→ 字幕/气泡。
永远把人物放在 Camera 里面，字幕放在 Camera 外面（字幕不随镜头晃动）。

**镜头语言**
- 每个镜头都要有运动：缓推（`zoom 1 → 1.1~1.2`）、缓拉、横移、聚焦说话人（`zoom 1.5~1.8` 对准上半身）。
- 单句台词的镜头：推近到说话人；两人对话：全景 → 谁说话推谁。
- 情绪高点：冲击（`hits` 放在重音那句的镜头内第 0 帧或台词开始处）+ `flash` / `speedlines`。
- 场景切换用 `transition`（`fade` 最常用，情绪转折用 `flash`，时间跳跃用 `wipe`）。
- 开场常用 `Motion blur={[14,0]}` 由虚到实；结尾 `Fx type="fade" direction="out"`。

**立绘**
- 脚踩底边（`y={1}`），高度 0.8~0.9；说话人 `talk` 一定要给。
- 登场用 `walk-left` / `walk-right` / `pop` / `slide-*`；退场用 `fade` / `slide-*`。
- 有差分就按台词换 `expression`；情绪大的镜头加 `tremble`。
- 多人同框：说话人略大、略靠前（z 更大），避免互相遮挡脸部。
- 背景杂乱时给立绘加 `outline` 与 `shadow`，让人物从背景里跳出来。

**字幕**
- 默认 `<Subtitles />` 放在 Stage 最外层（不随镜头动），样式 `manga`。
- 内心独白用 `style="narration"` 或 `position="center"`。
- 字幕别压住人脸：人物特写时字幕仍在底部，人物半身出画即可。

**节奏**
- 句间停顿 0.3~0.5s；换场 0.8~1.5s；片头留 0.5~0.8s，片尾留 1~1.5s。
- 一个镜头尽量只讲一件事；超过 3 句台词就该拆镜头或换景别。

---

## 七、常见错误

- 用了 `<Sequence>` → 帧号错位，镜头错开。改用 `<Shot>`。
- 镜头里用 `tl.startOf('l3')` 当局部帧 → 这是绝对帧。镜头内动画要用局部帧（镜头起点为 0）。
- 立绘被裁掉头 → `h` 太大或 `y` 太小；`h` 超过 1 时要确认头顶在画面内。
- 背景露黑边 → `Backdrop` 保持默认 `overscan`，推拉时 `zoom` 不要小于 1。
- 字幕不显示 → 没写 `<Subtitles />`，或写了但放在 `<Shot>` 外面被 `<Camera>` 影响。
- 改了台词没重新 `mj tts` → 时间轴还是旧的。
- 引用了不存在的素材 → 用 `mj info` 核对路径。
