# macOS 27 液态玻璃 + 地球轨道深空 60fps 网页设计标准（v1.4.2）

一套**零外部依赖、开箱即用**的个人 Web 控制台美化设计规范与可复用模板包，包含：纯净晶透液态玻璃令牌、双模动态背景（深空地球轨道 60fps / 浅色晨曦极光 0fps）、可选 Chromium 边缘透镜折射滤镜与交互规范。

## 文件清单

| 文件 | 说明 |
| --- | --- |
| `STANDARD.md` | 完整设计规范（原则、4 档玻璃令牌、地球轨道深空引擎、可访问性与版本规范） |
| `tokens-and-glass.css` | 可直接引入的 macOS 27 纯净液态玻璃与双模背景样式表 |
| `cosmos-v142.js` | 独立零依赖 60fps 地球轨道深空引擎（`window.initCosmosV136(opts)`） |
| `index.html` | 开箱即用的双模演示页（深空地球弧线 / 浅色晨曦极光） |
| `assets/` | 通用 PWA 图标模板（`favicon.svg`、`apple-touch-icon.png`、`icon-192.png`、`icon-512.png`、`manifest.json`） |

## 快速预览

```bash
python3 -m http.server 8000
# 浏览器打开本地 8000 端口预览 index.html
```

## 快速接入

### 1. 原生 HTML / 多页站
引入 `tokens-and-glass.css` 与 `cosmos-v142.js`，放置画布并启动：

```html
<canvas id="starfieldCanvas" class="starfield-canvas"></canvas>
<script src="./cosmos-v142.js"></script>
<script>
  window.initCosmosV136({
    canvas: document.getElementById('starfieldCanvas'),
    isDark: () => document.documentElement.getAttribute('data-theme') === 'dark',
  });
</script>
```

### 2. React / Vite 项目
将 `cosmos-v142.js` 放入 `src/components/`，在 `useEffect` 中调用 `window.initCosmosV136({ canvas, isDark })`，组件卸载时调用 `inst?.destroy()`。

### 3. 含未登录静态拦截的站点
若后端对未登录 `/static/*` 返回 `401`，请将登录页保持 **100% 内联自包含**（直接内联必要 CSS 与 `cosmos-v142.js`），切勿为了样式放宽鉴权。

## v1.4.2 核心特性

- **滚动俯仰视角**：可滚动页面顶端大气层近乎不可见，下滑过程中平滑升起至视口高度 **30%**；无滚动短页默认停留约 **13%** 低地平线构图。
- **24h 昼夜晨昏线 + 365d 季节历法**：太阳高光随时间推移，白昼城市灯光淡出、深夜气辉增强，晨曦/黄昏触发暖色切向散射；内置 8 场年度真实流星雨历法。
- **随机化太空事件调度**：指数分布随机间隔，按季节与昼夜动态加权触发人造卫星、脉冲星、新星、彗星、极光与流星群。
- **调试接口**：控制台执行 `window.__monitorSkyState()` 查看实时天文状态与视角比例。
