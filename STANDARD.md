# 网页美化设计标准（macOS 27 液态玻璃 + 地球轨道深空 60fps · v1.4.2）

> **适用范围**：个人自研 Web 控制台（导航面板、监控大盘、记账应用、AI 对话控制台、设备管理后台等）。  
> **例外边界**：第三方开源镜像不直接修改前端源码；拥有独立主题的子页面保留原样式。

---

## 一、核心设计原则

1. **零外部 CDN**：禁止引入外部字体或公共 CDN，字体走系统 SF Pro / PingFang SC 栈，图标使用内联 SVG 或本地图片。
2. **克制即真实**：背景只烘托玻璃质感，绝不与卡片/文字竞争焦点；禁止在卡片背后堆砌假轨道线、发光大太阳球、小行星带圆点或大面积模糊色块。
3. **60fps 性能优先**：严禁在大量重复小卡片上逐卡开启 `backdrop-filter`，真模糊只给顶栏/侧栏/搜索框/Dock/弹窗/右键菜单。
4. **双模原生协调**：深色模式为「地球轨道写实深空 60fps」，浅色模式为「晨曦极光丝绸渐变」并完全停绘星空 Canvas（0fps）。
5. **鉴权安全红线**：若站点拦截未登录 `/static/*`，登录页必须保持 100% 内联自包含，绝不为了美化放宽鉴权。

---

## 二、色彩与玻璃材质令牌（4 档统一标准）

```css
--glass-thin: saturate(135%) blur(8px);      /* 轻量胶囊条、遮罩、提示横幅 */
--glass-regular: saturate(160%) blur(16px);  /* 顶栏、侧栏、搜索框 */
--glass-thick: saturate(185%) blur(26px);    /* 悬浮 Dock、右键菜单、Toast、移动抽屉 */
--glass-sheet: saturate(200%) blur(36px);    /* 弹窗 Modal、居中 Spotlight 面板 */
```

- **深色模式（Pure Crystal Liquid Glass）**：底色 `#020308`；卡片 `rgba(255,255,255,0.036)`（无 `backdrop-filter`）；顶栏 `rgba(8,11,20,0.46)`；边框 `rgba(255,255,255,0.12)` + `mask-composite: exclude` 1.15px 纯白菲涅尔倒角；文字 `#F8FAFC` / `rgba(240,244,250,0.80)` / `rgba(218,226,240,0.66)`（WCAG AA+）。
- **浅色模式（Morning Silk Aurora）**：底色 `#EEF2F9`；双层极光丝带 `.aurora-ribbon-1/2`（天蓝/薰衣草/薄荷绿/暖杏，宽柔径向渐变，禁用重 `filter: blur()`）；文字 `#14161D` / `rgba(26,30,42,0.78)` / `rgba(38,44,60,0.66)`。
- **可选边缘透镜折射（Chromium 专属，自动回退）**：内联 `<svg><filter id="liquid-lens-filter">` + 128×128 边缘法线图（仅弯曲外边缘，保证内部文字锐利）。

---

## 三、动态背景规范（`cosmos-v142.js` · 原生 60fps）

- **驱动**：原生 `requestAnimationFrame` 全速 60fps（`dt ≤ 40ms`）；切后台或浅色模式立即停止 `rAF`；`prefers-reduced-motion: reduce` 静绘一帧；亮星精灵与地球顶部切片离屏预缓存，滚动零离屏重绘。
- **近地轨道地球视角与滚动俯仰（`getScrollProgress` + `computeApexRatio`）**：
  - 可滚动页面顶端（`0%`）地球弧线沉至视口底边以下 `2.5%`、大气散射淡化（`0.24`），近乎不可见呈纯净深空；下拉过程中平滑升起，滑到底端（`100%`）显现至视口高度 **30%**；
  - 不可滚动短页（含 `overflow-y: hidden` 或 `maxScroll < 64px` 的登录页）默认停留约 **13%** 低地平线构图；
  - 三层星野随滚动按景深上移（前景 `14%` / 中景 `8%` / 远景 `3.5%`），底部 `--sky-horizon-bottom` 同步由弱渐强。
- **真实可见行星（弱化版）**：同一天幕最多仅展示 **2 颗** 真实可见微点行星（金星/火星/木星/土星），无轨道线无大球盘。
- **24h 昼夜实时变化 + 365d 季节历法（`getEarthClockState`）**：
  - 太阳高光随 24 小时自东向西推移；白昼海面瑞利蓝提亮、羽状云层显现、城市灯光淡出；深夜增强 ISS 绿黄气辉带并点亮金色城市灯群；晨曦（~06:15）与黄昏（~18:00）在左右可见弧段触发暖色切向散射；
  - 随 `yearFrac` 调整地球轴倾角视觉偏移（±3.4°）、四季瑞利色温与极光权重；内置 8 场年度真实流星雨历法（象限仪座、天琴座、宝瓶座η、英仙座、猎户座、狮子座、双子座、小熊座）。
- **随机化太空事件调度（`maybeTriggerRandomSpaceEvent` + `randExpMs`）**：指数分布随机间隔（4.8–28s，均值 11.5s），按季节与昼夜动态加权抽取 `satellite`（含铱星闪光）、`pulsar`、`nova`、`comet`、`aurora` 以及稀有流星群 `flurry`；配合 5 类天文流星（常规针尖 / 元素光谱 / 持久电离余迹 / 双生偶 / 碎裂火流星）。
- **调试接口**：`window.__monitorSkyState()` 返回 `season` / `phase` / `hour` / `dayOfYear` / `daylight` / `shower` / `scrollProgress` / `targetScrollProgress` / `earthVisiblePct`。

---

## 四、通用交互与可访问性

- 流体滑块 `.seg-thumb` 与侧栏滑动高亮 `.nav-active-pill`（首次测量跳过过渡）。
- `:focus-visible` 统一蓝光焦点环；必配 `prefers-reduced-motion`、`prefers-reduced-transparency`、`prefers-contrast: more`。
- 移动端 `≤620px` 零横向溢出；PWA 配 `favicon.svg`、180/192/512 PNG 与 `manifest.json`。
- 静态变更必升查询版本（如 `?v=1.4.2`）或 Service Worker 缓存版本；发版前必备份旧静态目录与镜像标签。
