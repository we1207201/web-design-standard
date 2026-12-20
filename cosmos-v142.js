/* Personal Web Design Standard · Living 24h + 365d Earth-From-Orbit Deep Space 60fps (v1.4.2)
 * - Scroll-coupled orbital camera pitch: atmosphere barely visible at top -> rises smoothly to 30% at bottom
 * - Real 24-hour diurnal terminator, sunlit/nightside city lights & dawn/dusk tangent glow
 * - Real 365-day seasonal Earth tilt, Rayleigh scattering tint & 8 annual meteor shower calendars
 * - Stochastic Poisson-like random scheduler for all space events (zero scripted repetition)
 * - Native 60fps · Offscreen cached Earth limb & star sprites · Light mode 0fps pause
 */
(function (global) {
  'use strict';

  function initCosmosV136(opts) {
    opts = opts || {};
    var canvas = opts.canvas || document.getElementById('starfieldCanvas');
    if (!canvas || !canvas.getContext) return null;
    var ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return null;

    var isDarkFn = opts.isDark || function () {
      var dt = document.documentElement.getAttribute('data-theme');
      if (dt === 'dark') return true;
      if (dt === 'light') return false;
      if (document.documentElement.classList.contains('dark')) return true;
      return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    };

    var reducedMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var finePointer = Boolean(window.matchMedia && window.matchMedia('(pointer: fine)').matches);

    var width = 0, height = 0, dpr = 1;
    var stars = [], meteors = [], meteorTrains = [], meteorSparks = [];
    var rafId = 0, lastTs = 0, elapsedMs = 0;
    var nextMeteorAt = 1600 + Math.random() * 2400;
    var nextEventAt = 2800 + Math.random() * 4800;
    var lastScrollY = window.scrollY || 0, smoothScrollY = lastScrollY;
    var smoothScrollP = 0, currentApexRatio = -0.025;
    var pointer = { tx: 0, ty: 0, x: 0, y: 0 };
    var startEpochSec = Date.now() / 1000;
    var disposed = false;

    // Offscreen Earth cache rebuilt only on resize or meaningful diurnal/seasonal shift
    var earthLayer = null;
    var earthCacheKey = '';
    var earthParams = { cx: 0, r: 0, apexOffset: 0, tilt: 0 };
    var cityClusters = [];
    var cloudBands = [];

    function getScrollProgress() {
      var doc = document.documentElement;
      var body = document.body;
      var scrollH = Math.max(doc ? doc.scrollHeight : 0, body ? body.scrollHeight : 0);
      var maxScroll = Math.max(0, scrollH - height);
      var bStyle = body && window.getComputedStyle ? window.getComputedStyle(body) : null;
      var dStyle = doc && window.getComputedStyle ? window.getComputedStyle(doc) : null;
      var locked = (bStyle && bStyle.overflowY === "hidden") || (dStyle && dStyle.overflowY === "hidden");
      if (locked || maxScroll < 64) {
        // Non-scrollable short pages (e.g. login gate): calm 13% orbital preview
        return { p: 0.45, maxScroll: 0 };
      }
      var sy = Math.max(0, Math.min(maxScroll, lastScrollY));
      return { p: sy / maxScroll, maxScroll: maxScroll };
    }

    function computeApexRatio(p, ecs) {
      var clamped = Math.max(0, Math.min(1, p));
      var eased = Math.pow(clamped, 0.92);
      // Top of page (p=0): limb sits 2.5% below viewport edge (atmosphere barely visible)
      // Bottom of page (p=1): limb rises smoothly to 30% of viewport height
      var seasonalShift = Math.cos(ecs.yearFrac * Math.PI * 2) * 0.005 * clamped;
      return Math.max(-0.03, Math.min(0.305, -0.025 + eased * 0.325 + seasonalShift));
    }

    // Annual real meteor shower calendar
    var SHOWERS = [
      { id: 'quadrantids', name: '象限仪座流星雨', m: 1,  d0: 1,  d1: 5,  angle: 132, boost: 1.45, tint: 'ice' },
      { id: 'lyrids',      name: '天琴座流星雨',   m: 4,  d0: 16, d1: 25, angle: 142, boost: 1.25, tint: 'mg' },
      { id: 'eta_aquarid', name: '宝瓶座η流星雨',  m: 5,  d0: 1,  d1: 10, angle: 152, boost: 1.30, tint: 'fe' },
      { id: 'perseids',    name: '英仙座流星雨',   m: 8,  d0: 8,  d1: 15, angle: 138, boost: 1.65, tint: 'mg' },
      { id: 'orionids',    name: '猎户座流星雨',   m: 10, d0: 17, d1: 25, angle: 144, boost: 1.30, tint: 'ca' },
      { id: 'leonids',     name: '狮子座流星雨',   m: 11, d0: 14, d1: 21, angle: 135, boost: 1.40, tint: 'na' },
      { id: 'geminids',    name: '双子座流星雨',   m: 12, d0: 10, d1: 16, angle: 140, boost: 1.75, tint: 'na' },
      { id: 'ursids',      name: '小熊座流星雨',   m: 12, d0: 17, d1: 26, angle: 148, boost: 1.35, tint: 'fe' },
    ];

    function getActiveShower(date) {
      var m = date.getMonth() + 1, d = date.getDate();
      for (var i = 0; i < SHOWERS.length; i++) {
        var s = SHOWERS[i];
        if (s.m === m && d >= s.d0 && d <= s.d1) return s;
      }
      return null;
    }

    // Real 24h diurnal + 365d seasonal astronomical state
    function getEarthClockState(date) {
      var startOfYear = new Date(date.getFullYear(), 0, 0).getTime();
      var dayOfYear = Math.floor((date.getTime() - startOfYear) / 86400000);
      var daysInYear = ((new Date(date.getFullYear(), 1, 29).getMonth() === 1) ? 366 : 365);
      var yearFrac = (dayOfYear % daysInYear) / daysInYear;
      var hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
      var dayFrac = hour / 24;

      // Smooth axial tilt oscillation across seasons (±3.4° visual obliquity shift)
      var seasonalTilt = Math.sin((yearFrac - 0.22) * Math.PI * 2) * 0.06;

      // Season index & Rayleigh atmosphere palette shift
      var month = date.getMonth() + 1;
      var season = (month >= 3 && month <= 5) ? 'spring'
        : (month >= 6 && month <= 8) ? 'summer'
        : (month >= 9 && month <= 11) ? 'autumn' : 'winter';

      // Continuous sunlight level (0 = deep midnight, 1 = bright noon)
      var sunElev = Math.sin((hour - 6) / 12 * Math.PI); // +1 at 12:00, -1 at 00:00
      var daylight = Math.max(0, Math.min(1, (sunElev + 0.18) / 0.85));
      var nightFactor = 1 - daylight;

      // Dawn/dusk warmth peak at sunrise (~06:15) and sunset (~18:00)
      var dawnW = Math.exp(-Math.pow((hour - 6.2) / 1.35, 2));
      var duskW = Math.exp(-Math.pow((hour - 18.0) / 1.35, 2));
      var twilightWarm = Math.max(dawnW, duskW);
      var twilightSide = dawnW >= duskW ? -1 : 1; // Dawn on left/east tangent, dusk on right/west

      var phaseName = dawnW > 0.35 ? '晨曦' : duskW > 0.35 ? '黄昏' : daylight > 0.55 ? '白昼' : '深夜';
      var isWinter = season === 'winter';

      return {
        dayOfYear: dayOfYear,
        yearFrac: yearFrac,
        hour: hour,
        dayFrac: dayFrac,
        season: season,
        phaseName: phaseName,
        seasonalTilt: seasonalTilt,
        daylight: daylight,
        nightFactor: nightFactor,
        twilightWarm: twilightWarm,
        twilightSide: twilightSide,
        auroraBoost: isWinter ? 1.45 : (season === 'autumn' ? 1.15 : 0.78),
        shower: getActiveShower(date),
      };
    }

    // Exponential-like random interval for natural unscripted event spacing
    function randExpMs(meanMs, minMs, maxMs) {
      var u = Math.max(0.001, Math.random());
      var v = -Math.log(u) * meanMs;
      return Math.max(minMs, Math.min(maxMs, v));
    }

    var DARK_PALETTE = [
      [248, 250, 255], [202, 228, 255], [176, 214, 255],
      [255, 241, 208], [255, 214, 165], [224, 206, 255],
    ];

    var heroSprites = DARK_PALETTE.map(function (rgb) {
      var sz = 48, off = document.createElement('canvas');
      off.width = sz; off.height = sz;
      var octx = off.getContext('2d'), mid = sz / 2;
      var glow = octx.createRadialGradient(mid, mid, 0, mid, mid, mid * 0.42);
      glow.addColorStop(0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.74)');
      glow.addColorStop(0.28, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.14)');
      glow.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
      octx.fillStyle = glow;
      octx.beginPath(); octx.arc(mid, mid, mid * 0.42, 0, Math.PI * 2); octx.fill();
      octx.lineWidth = 0.65;
      var hGrad = octx.createLinearGradient(mid - 13, mid, mid + 13, mid);
      hGrad.addColorStop(0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
      hGrad.addColorStop(0.5, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.30)');
      hGrad.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
      octx.strokeStyle = hGrad;
      octx.beginPath(); octx.moveTo(mid - 13, mid); octx.lineTo(mid + 13, mid); octx.stroke();
      var vGrad = octx.createLinearGradient(mid, mid - 13, mid, mid + 13);
      vGrad.addColorStop(0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
      vGrad.addColorStop(0.5, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.30)');
      vGrad.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
      octx.strokeStyle = vGrad;
      octx.beginPath(); octx.moveTo(mid, mid - 13); octx.lineTo(mid, mid + 13); octx.stroke();
      octx.fillStyle = 'rgba(255,255,255,0.95)';
      octx.beginPath(); octx.arc(mid, mid, 1.4, 0, Math.PI * 2); octx.fill();
      return off;
    });

    // At most 2 real-sky visible wandering planets on any given date
    var PLANET_CATALOG = [
      { id: 'venus',   r: 1.75, color: [248, 240, 218], alpha: 0.78, glint: true },
      { id: 'mars',    r: 1.25, color: [224, 134, 102], alpha: 0.56 },
      { id: 'jupiter', r: 1.65, color: [236, 214, 176], alpha: 0.68, glint: true },
      { id: 'saturn',  r: 1.30, color: [226, 208, 168], alpha: 0.58 },
    ];
    var WANDERER_GLINTS = {};
    PLANET_CATALOG.forEach(function (p) {
      if (!p.glint) return;
      var sz = Math.ceil(p.r * 9), off = document.createElement('canvas');
      off.width = sz; off.height = sz;
      var octx = off.getContext('2d'), mid = sz / 2, rgb = p.color;
      var g = octx.createRadialGradient(mid, mid, 0, mid, mid, mid);
      g.addColorStop(0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (p.alpha * 0.28).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      octx.fillStyle = g;
      octx.beginPath(); octx.arc(mid, mid, mid, 0, Math.PI * 2); octx.fill();
      WANDERER_GLINTS[p.id] = off;
    });

    var METEOR_SPECTRA = {
      ice: { head: [255, 255, 255], mid: [176, 220, 255], tail: [96, 150, 240] },
      mg:  { head: [242, 255, 248], mid: [132, 246, 206], tail: [56, 178, 168] },
      na:  { head: [255, 248, 228], mid: [255, 198, 118], tail: [214, 112, 72] },
      ca:  { head: [250, 246, 255], mid: [198, 174, 255], tail: [120, 96, 224] },
      fe:  { head: [255, 252, 242], mid: [255, 226, 168], tail: [196, 148, 92] },
    };

    // Active stochastic space event slots (can overlap occasionally or stay serenely quiet!)
    var activeEvents = {
      satellite: null,
      pulsar: null,
      comet: null,
      nova: null,
      aurora: null,
    };

    function updateHorizonMood(ecs, pOverride) {
      var root = document.documentElement;
      var dk = isDarkFn();
      var tw = ecs.twilightWarm;
      var p = (typeof pOverride === 'number') ? pOverride : smoothScrollP;
      var depthScale = 0.08 + Math.min(1, Math.max(0, p)) * 0.92;
      var bottom = 'transparent', top = 'transparent';
      if (tw > 0.14) {
        bottom = dk
          ? 'rgba(255,156,102,' + (tw * 0.16 * depthScale).toFixed(3) + ')'
          : 'rgba(255,184,124,' + (tw * 0.28 * depthScale).toFixed(3) + ')';
        top = dk
          ? 'rgba(64,92,172,' + (0.08 + tw * 0.08).toFixed(3) + ')'
          : 'rgba(136,184,255,' + (0.14 + tw * 0.10).toFixed(3) + ')';
      } else if (dk) {
        bottom = ecs.daylight > 0.5
          ? 'rgba(24,78,158,' + (0.17 * depthScale).toFixed(3) + ')'
          : 'rgba(14,44,92,' + (0.13 * depthScale).toFixed(3) + ')';
        top = ecs.daylight > 0.5 ? 'rgba(10,32,76,0.12)' : 'rgba(6,14,32,0.16)';
      }
      root.style.setProperty('--sky-horizon-bottom', bottom);
      root.style.setProperty('--sky-horizon-top', top);
    }

    function buildEarthLayer(ecs) {
      var r = Math.max(width, height) * 1.65;
      var pad = 40;
      // Subtle horizontal seasonal shift; vertical elevation is decoupled for silky 60fps scroll pitch!
      var cx = width * (0.56 + Math.sin(ecs.seasonalTilt * 10) * 0.08);
      var apexOffset = Math.ceil(height * 0.15) + pad;
      var offH = Math.ceil(height * 0.55 + pad * 2);
      earthParams = { cx: cx, r: r, apexOffset: apexOffset, tilt: ecs.seasonalTilt };

      var off = document.createElement('canvas');
      off.width = Math.round(width + pad * 2);
      off.height = offH;
      var octx = off.getContext('2d');
      var lx = cx + pad, ly = apexOffset + r;

      // Seasonal atmospheric Rayleigh tint (slightly crisper cyan in winter, aqua in spring, rich cobalt in summer, indigo-gold in autumn)
      var limbRgb = ecs.season === 'spring' ? [108, 214, 246]
        : ecs.season === 'summer' ? [102, 198, 255]
        : ecs.season === 'autumn' ? [124, 192, 248]
        : [138, 218, 255];
      var dayGlowBoost = 1 + ecs.daylight * 0.32;

      // 1. Atmospheric outer scatter behind Earth's curved horizon
      var outerGlow = octx.createRadialGradient(lx, ly, r * 0.992, lx, ly, r * 1.078);
      outerGlow.addColorStop(0, 'rgba(' + limbRgb[0] + ',' + limbRgb[1] + ',' + limbRgb[2] + ',' + Math.min(0.46, 0.30 * dayGlowBoost).toFixed(3) + ')');
      outerGlow.addColorStop(0.18, 'rgba(54,146,245,' + Math.min(0.24, 0.15 * dayGlowBoost).toFixed(3) + ')');
      outerGlow.addColorStop(0.48, 'rgba(16,76,178,' + (0.062 * dayGlowBoost).toFixed(3) + ')');
      outerGlow.addColorStop(1, 'rgba(6,24,68,0)');
      octx.fillStyle = outerGlow;
      octx.beginPath();
      octx.arc(lx, ly, r * 1.078, Math.PI * 1.18, Math.PI * 1.82);
      octx.fill();

      // 2. Paper-thin ISS atmospheric green-amber airglow band (vivid at night, subtle in daylight)
      var airglowAlpha = 0.045 + ecs.nightFactor * 0.065 * Math.min(1.3, ecs.auroraBoost);
      var airglowR = r + Math.max(18, Math.min(34, height * 0.032));
      var agGrad = octx.createRadialGradient(lx, ly, airglowR - 6, lx, ly, airglowR + 7);
      agGrad.addColorStop(0, 'rgba(72,214,168,0)');
      agGrad.addColorStop(0.48, 'rgba(84,224,178,' + airglowAlpha.toFixed(3) + ')');
      agGrad.addColorStop(0.70, 'rgba(182,232,162,' + (airglowAlpha * 0.56).toFixed(3) + ')');
      agGrad.addColorStop(1, 'rgba(72,214,168,0)');
      octx.fillStyle = agGrad;
      octx.beginPath();
      octx.arc(lx, ly, airglowR + 7, Math.PI * 1.22, Math.PI * 1.78);
      octx.arc(lx, ly, airglowR - 6, Math.PI * 1.78, Math.PI * 1.22, true);
      octx.closePath();
      octx.fill();

      // 3. Earth body with real 24-hour sunlit vs nightside terminator
      octx.save();
      octx.beginPath();
      octx.arc(lx, ly, r, 0, Math.PI * 2);
      octx.clip();

      // Sun hotspot sweeps across Earth's horizon from east (left) at morning -> center at noon -> west (right) at evening
      var sunHoriz = Math.max(-0.46, Math.min(0.46, (ecs.hour - 12) / 14));
      var sunX = lx + width * sunHoriz;
      var sunY = ly - r * 0.98;

      var bodyGrad = octx.createRadialGradient(sunX, sunY, r * 0.04, sunX, sunY + r * 0.14, r * 0.68);
      var oceanAlpha = 0.86 + ecs.daylight * 0.08;
      var oceanR = Math.round(8 + ecs.daylight * 16);
      var oceanG = Math.round(24 + ecs.daylight * 48);
      var oceanB = Math.round(56 + ecs.daylight * 84);
      bodyGrad.addColorStop(0, 'rgba(' + oceanR + ',' + oceanG + ',' + oceanB + ',' + oceanAlpha.toFixed(2) + ')');
      bodyGrad.addColorStop(0.28, 'rgba(' + Math.round(4 + ecs.daylight * 9) + ',' + Math.round(14 + ecs.daylight * 26) + ',' + Math.round(34 + ecs.daylight * 46) + ',0.94)');
      bodyGrad.addColorStop(0.62, 'rgba(2,5,14,0.98)');
      bodyGrad.addColorStop(1, 'rgba(1,2,7,1)');
      octx.fillStyle = bodyGrad;
      octx.fillRect(0, 0, off.width, off.height);

      // Inner Rayleigh limb sheen
      var limbGrad = octx.createRadialGradient(lx, ly, r * 0.968, lx, ly, r * 1.002);
      limbGrad.addColorStop(0, 'rgba(18,72,168,0)');
      limbGrad.addColorStop(0.68, 'rgba(46,138,240,' + Math.min(0.36, 0.22 * dayGlowBoost).toFixed(3) + ')');
      limbGrad.addColorStop(0.92, 'rgba(' + limbRgb[0] + ',' + limbRgb[1] + ',' + limbRgb[2] + ',' + Math.min(0.56, 0.42 * dayGlowBoost).toFixed(3) + ')');
      limbGrad.addColorStop(1, 'rgba(220,244,255,' + Math.min(0.68, 0.52 * dayGlowBoost).toFixed(3) + ')');
      octx.fillStyle = limbGrad;
      octx.beginPath();
      octx.arc(lx, ly, r, 0, Math.PI * 2);
      octx.fill();

      // Dynamic orbital dawn/dusk tangent glow anchored ON the visible curved limb
      var tw = ecs.twilightWarm;
      if (tw > 0.05) {
        var tdx = ecs.twilightSide * width * 0.34;
        var tx = lx + tdx;
        var ty = ly - Math.sqrt(Math.max(0, r * r - tdx * tdx));
        var dawnGrad = octx.createRadialGradient(tx, ty, 6, tx, ty, width * 0.42);
        dawnGrad.addColorStop(0, 'rgba(255,204,142,' + (0.42 * tw).toFixed(3) + ')');
        dawnGrad.addColorStop(0.26, 'rgba(255,140,104,' + (0.20 * tw).toFixed(3) + ')');
        dawnGrad.addColorStop(0.56, 'rgba(92,168,245,' + (0.10 * tw).toFixed(3) + ')');
        dawnGrad.addColorStop(1, 'rgba(12,48,128,0)');
        octx.fillStyle = dawnGrad;
        octx.fillRect(0, 0, off.width, off.height);
      }

      octx.restore();

      // Subtle atmospheric dawn/dusk scatter bleeding just outside the curved horizon arc
      if (tw > 0.05) {
        var odx = ecs.twilightSide * width * 0.34;
        var ox = lx + odx;
        var oy = ly - Math.sqrt(Math.max(0, r * r - odx * odx));
        var outDawn = octx.createRadialGradient(ox, oy, 4, ox, oy, width * 0.36);
        outDawn.addColorStop(0, 'rgba(255,186,122,' + (0.22 * tw).toFixed(3) + ')');
        outDawn.addColorStop(0.32, 'rgba(255,126,92,' + (0.09 * tw).toFixed(3) + ')');
        outDawn.addColorStop(1, 'rgba(255,126,92,0)');
        octx.fillStyle = outDawn;
        octx.fillRect(0, 0, off.width, off.height);
      }

      // 4. Razor-sharp Rayleigh horizon rim
      octx.save();
      octx.strokeStyle = 'rgba(208,238,255,' + Math.min(0.52, 0.34 * dayGlowBoost).toFixed(3) + ')';
      octx.lineWidth = 1.6;
      octx.beginPath();
      octx.arc(lx, ly, r, Math.PI * 1.24, Math.PI * 1.76);
      octx.stroke();
      octx.restore();

      earthLayer = { canvas: off, pad: pad, apexOffset: apexOffset };

      // Seed persistent city clusters & soft cloud wisps only once on resize (keep positions stable across hour ticks!)
      if (!cityClusters.length || Math.abs(cityClusters._r - r) > 20) {
        cityClusters = [];
        cityClusters._r = r;
        for (var c = 0; c < 15; c++) {
          var baseAng = Math.PI * (1.30 + Math.random() * 0.40);
          var baseDepth = r * (0.958 + Math.random() * 0.034);
          var dots = 7 + Math.floor(Math.random() * 14);
          for (var d = 0; d < dots; d++) {
            cityClusters.push({
              ang: baseAng + (Math.random() - 0.5) * 0.026,
              rad: baseDepth + (Math.random() - 0.5) * r * 0.014,
              size: d < 2 ? 0.85 + Math.random() * 0.45 : 0.35 + Math.random() * 0.55,
              alpha: d < 2 ? 0.40 + Math.random() * 0.28 : 0.14 + Math.random() * 0.26,
              warm: Math.random() < 0.82,
            });
          }
        }
        cloudBands = [];
        for (var cb = 0; cb < 11; cb++) {
          cloudBands.push({
            ang: Math.PI * (1.26 + Math.random() * 0.48),
            rad: r * (0.972 + Math.random() * 0.022),
            rx: 55 + Math.random() * 98,
            ry: 12 + Math.random() * 18,
            alpha: 0.055 + Math.random() * 0.055,
          });
        }
      }
    }

    function drawEarthFromOrbit(ecs) {
      if (!earthLayer) return;
      var apexRatio = computeApexRatio(smoothScrollP, ecs);
      currentApexRatio = apexRatio;
      var targetApexY = height * (1 - apexRatio);
      var px = pointer.x * 3.5;
      var py = pointer.y * 3.5;
      var pad = earthLayer.pad;
      var drawX = -pad + px;
      var drawY = targetApexY - earthLayer.apexOffset + py;

      // Subtle atmospheric fade at the very top of the page so the limb whispers softly then rises crisply
      var atmoAlpha = 0.24 + Math.min(1, smoothScrollP / 0.28) * 0.76;
      ctx.save();
      ctx.globalAlpha = atmoAlpha;
      ctx.drawImage(earthLayer.canvas, drawX, drawY);
      ctx.restore();

      // Continuous real-time 24h orbital axial rotation + gentle live ISS motion
      var rotAng = (ecs.dayFrac * Math.PI * 2 * 0.08) + (elapsedMs / 1000) * 0.00055;
      var cx = earthParams.cx + px;
      var cy = targetApexY + earthParams.r + py;
      var r = earthParams.r;

      if (targetApexY > height + 40) return;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r - 0.5, 0, Math.PI * 2);
      ctx.clip();

      // Soft feathered cloud wisps (slightly brighter during daytime!)
      var cloudMul = (0.85 + ecs.daylight * 0.85) * atmoAlpha;
      for (var cb = 0; cb < cloudBands.length; cb++) {
        var b = cloudBands[cb];
        var angB = b.ang - rotAng * 1.15;
        var bx = cx + Math.cos(angB) * b.rad;
        var by = cy + Math.sin(angB) * b.rad;
        if (by < -60 || by > height + 60 || bx < -160 || bx > width + 160) continue;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(angB + Math.PI / 2);
        ctx.scale(1, b.ry / b.rx);
        var cg = ctx.createRadialGradient(0, 0, 0, 0, 0, b.rx);
        var ca = Math.min(0.22, b.alpha * cloudMul);
        cg.addColorStop(0, 'rgba(218,236,255,' + ca.toFixed(3) + ')');
        cg.addColorStop(0.55, 'rgba(182,216,250,' + (ca * 0.36).toFixed(3) + ')');
        cg.addColorStop(1, 'rgba(182,216,250,0)');
        ctx.fillStyle = cg;
        ctx.beginPath(); ctx.arc(0, 0, b.rx, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      // Golden city lights shine brightly at night and fade gracefully out during sunlit daytime
      var cityMul = (0.14 + ecs.nightFactor * 0.86) * atmoAlpha;
      if (cityMul > 0.15) {
        for (var i = 0; i < cityClusters.length; i++) {
          var cl = cityClusters[i];
          var ang = cl.ang - rotAng;
          var x = cx + Math.cos(ang) * cl.rad;
          var y = cy + Math.sin(ang) * cl.rad;
          if (y < -4 || y > height + 4 || x < -4 || x > width + 4) continue;
          var a = cl.alpha * cityMul;
          ctx.fillStyle = cl.warm
            ? 'rgba(255,204,134,' + a.toFixed(3) + ')'
            : 'rgba(210,232,255,' + (a * 0.72).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(x, y, cl.size, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    }

    function gaussRand() {
      var u = 0, v = 0;
      while (u === 0) u = Math.random();
      while (v === 0) v = Math.random();
      return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    }

    function buildStars() {
      var area = width * height;
      var total = Math.max(120, Math.min(280, Math.round(area / 5600)));
      stars = [];
      for (var i = 0; i < total; i++) {
        var rPick = Math.random();
        var inMW = i < total * 0.34;
        var x, y;
        if (inMW) {
          var t = Math.random();
          var spread = gaussRand() * Math.min(width, height) * 0.12;
          x = (width * (0.96 - t * 0.92) + spread * 0.72 + width) % width;
          y = (height * (0.04 + t * 0.80) + spread * 0.62 + height) % height;
        } else {
          x = Math.random() * width;
          y = Math.random() * height * 0.90;
        }
        var layer, radius, baseAlpha, isHero = false;
        if (rPick < 0.018 && !inMW) {
          layer = 3; radius = 1.15 + Math.random() * 0.45; baseAlpha = 0.68 + Math.random() * 0.24; isHero = true;
        } else if (rPick < 0.24) {
          layer = 2; radius = 0.65 + Math.random() * 0.42; baseAlpha = 0.36 + Math.random() * 0.34;
        } else {
          layer = 1; radius = 0.35 + Math.random() * 0.36; baseAlpha = 0.14 + Math.random() * 0.28;
        }
        var colorIdx = Math.floor(Math.pow(Math.random(), 1.35) * DARK_PALETTE.length);
        var speedScale = layer === 3 ? 0.0016 : layer === 2 ? 0.0009 : 0.0004;
        stars.push({
          x: x, y: y, layer: layer, radius: radius, baseAlpha: baseAlpha, isHero: isHero, colorIdx: colorIdx,
          twinklePhase: Math.random() * Math.PI * 2, twinkleSpeed: 0.00035 + Math.random() * 0.0010,
          twinkleAmp: isHero ? 0.14 : 0.20,
          vx: -speedScale * (0.65 + Math.random() * 0.55),
          vy: speedScale * (0.20 + Math.random() * 0.28),
        });
      }
    }

    function resize() {
      width = window.innerWidth || 1280;
      height = window.innerHeight || 800;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildStars();
      earthCacheKey = '';
      if (reducedMotion && isDarkFn()) renderFrame(0);
    }

    function drawVisiblePlanets(ecs) {
      if (width < 600) return;
      var d = ecs.dayOfYear;
      var smoothSec = startEpochSec + elapsedMs / 1000;
      var pxShift = pointer.x * 3;
      var pyShift = pointer.y * 3 - smoothScrollP * height * 0.095;
      var pair = [
        { p: PLANET_CATALOG[d % PLANET_CATALOG.length], xFrac: 0.16 + ((d * 7 + Math.floor(ecs.hour)) % 24) / 100, yFrac: 0.14 + ((d * 3) % 14) / 100, driftSec: 5400 },
        { p: PLANET_CATALOG[(d + 2) % PLANET_CATALOG.length], xFrac: 0.68 + ((d * 5 + Math.floor(ecs.hour)) % 22) / 100, yFrac: 0.20 + ((d * 11) % 14) / 100, driftSec: 9600 },
      ];
      for (var i = 0; i < pair.length; i++) {
        var vp = pair[i], p = vp.p, rgb = p.color;
        var drift = ((smoothSec % vp.driftSec) / vp.driftSec) * 0.018;
        var x = width * (vp.xFrac + drift) + pxShift;
        var y = height * (vp.yFrac - drift * 0.35) + pyShift;
        var glint = WANDERER_GLINTS[p.id];
        if (glint) ctx.drawImage(glint, x - glint.width / 2, y - glint.height / 2);
        ctx.fillStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (p.alpha * (0.65 + ecs.nightFactor * 0.35)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(x, y, p.r, 0, Math.PI * 2); ctx.fill();
      }
    }

    function pickSpec(kind, shower) {
      if (kind === 'classic') {
        if (shower && Math.random() < 0.45) return METEOR_SPECTRA[shower.tint] || METEOR_SPECTRA.ice;
        return METEOR_SPECTRA.ice;
      }
      var pool = kind === 'bolide'
        ? [METEOR_SPECTRA.mg, METEOR_SPECTRA.na, METEOR_SPECTRA.fe]
        : [METEOR_SPECTRA.mg, METEOR_SPECTRA.na, METEOR_SPECTRA.ca, METEOR_SPECTRA.fe];
      return pool[Math.floor(Math.random() * pool.length)];
    }

    function makeMeteor(o) {
      return {
        kind: o.kind, spec: o.spec, delay: o.delay || 0,
        startX: o.x, startY: o.y, x: o.x, y: o.y, vx: o.vx, vy: o.vy,
        len: o.len, life: 0, maxLife: o.maxLife, width: o.width,
        flareAt: o.flareAt || 0, flared: false, trainLeft: Boolean(o.hasTrain),
      };
    }

    function spawnMeteor(ecs, forcedDelay) {
      var r = Math.random();
      var kind = r < 0.40 ? 'classic' : r < 0.64 ? 'chromatic' : r < 0.79 ? 'train' : r < 0.90 ? 'twin' : 'bolide';
      var shower = ecs.shower;
      var baseAngle = shower ? shower.angle + (Math.random() - 0.5) * 32 : 118 + Math.random() * 64;
      // Occasionally allow opposite-direction sporadic meteor for true randomness
      if (!shower && Math.random() < 0.25) baseAngle = 22 + Math.random() * 38;
      var angle = baseAngle * Math.PI / 180;
      var goingRight = Math.cos(angle) > 0;
      var startX = goingRight ? width * (0.04 + Math.random() * 0.52) : width * (0.30 + Math.random() * 0.66);
      var startY = height * (0.02 + Math.random() * 0.28);
      var spec = pickSpec(kind, shower);

      if (kind === 'twin') {
        var spdA = 0.48 + Math.random() * 0.28, spdB = spdA * (0.84 + Math.random() * 0.18);
        var perpX = -Math.sin(angle), perpY = Math.cos(angle), sep = 9 + Math.random() * 16;
        meteors.push(makeMeteor({ kind: 'classic', spec: spec, delay: forcedDelay || 0, x: startX, y: startY, vx: Math.cos(angle) * spdA, vy: Math.sin(angle) * spdA, len: 92 + Math.random() * 68, maxLife: 760 + Math.random() * 300, width: 0.9 + Math.random() * 0.28 }));
        meteors.push(makeMeteor({ kind: 'classic', spec: Math.random() < 0.5 ? spec : METEOR_SPECTRA.ice, delay: (forcedDelay || 0) + 170 + Math.random() * 260, x: startX + perpX * sep, y: startY + perpY * sep, vx: Math.cos(angle + (Math.random() - 0.5) * 0.03) * spdB, vy: Math.sin(angle + (Math.random() - 0.5) * 0.03) * spdB, len: 64 + Math.random() * 48, maxLife: 700 + Math.random() * 260, width: 0.62 + Math.random() * 0.22 }));
        return;
      }
      if (kind === 'bolide') {
        var bs = 0.36 + Math.random() * 0.20;
        meteors.push(makeMeteor({ kind: 'bolide', spec: spec, delay: forcedDelay || 0, x: startX, y: startY, vx: Math.cos(angle) * bs, vy: Math.sin(angle) * bs, len: 145 + Math.random() * 90, maxLife: 1120 + Math.random() * 380, width: 1.55 + Math.random() * 0.55, flareAt: 0.64 + Math.random() * 0.16, hasTrain: true }));
        return;
      }
      var spd = kind === 'train' ? 0.42 + Math.random() * 0.24 : 0.46 + Math.random() * 0.38;
      meteors.push(makeMeteor({ kind: kind, spec: spec, delay: forcedDelay || 0, x: startX, y: startY, vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd, len: kind === 'train' ? 128 + Math.random() * 82 : 82 + Math.random() * 94, maxLife: kind === 'train' ? 940 + Math.random() * 360 : 720 + Math.random() * 440, width: kind === 'chromatic' ? 1.0 + Math.random() * 0.42 : kind === 'train' ? 1.15 + Math.random() * 0.38 : 0.70 + Math.random() * 0.34, hasTrain: kind === 'train' }));
    }

    // Stochastic random space event dispatcher (no rigid repeating order!)
    function maybeTriggerRandomSpaceEvent(ecs) {
      if (elapsedMs < nextEventAt) return;
      // Weighted stochastic pool adjusted by real season & time-of-day
      var pool = [
        { type: 'satellite', weight: 2.2 },
        { type: 'pulsar',    weight: 1.6 },
        { type: 'nova',      weight: 1.3 },
        { type: 'comet',     weight: 0.9 },
        { type: 'aurora',    weight: 1.5 * ecs.auroraBoost * (0.4 + ecs.nightFactor * 0.6) },
        { type: 'flurry',    weight: ecs.shower ? 1.35 : 0.45 },
      ];
      var totalW = 0;
      for (var i = 0; i < pool.length; i++) totalW += pool[i].weight;
      var pick = Math.random() * totalW, chosen = pool[0].type;
      for (var j = 0; j < pool.length; j++) {
        pick -= pool[j].weight;
        if (pick <= 0) { chosen = pool[j].type; break; }
      }

      if (chosen === 'satellite' && !activeEvents.satellite) {
        var ltr = Math.random() < 0.5;
        activeEvents.satellite = {
          x0: ltr ? -28 : width + 28, x1: ltr ? width + 28 : -28,
          y0: height * (0.05 + Math.random() * 0.32), y1: height * (0.03 + Math.random() * 0.36),
          curve: (Math.random() - 0.5) * 44, flareAt: 0.25 + Math.random() * 0.50,
          life: 0, maxLife: 11000 + Math.random() * 9000,
        };
      } else if (chosen === 'pulsar' && !activeEvents.pulsar) {
        var pt = 0.08 + Math.random() * 0.84;
        activeEvents.pulsar = {
          x: width * (0.94 - pt * 0.88) + (Math.random() - 0.5) * width * 0.16,
          y: height * (0.06 + pt * 0.60) + (Math.random() - 0.5) * height * 0.10,
          life: 0, maxLife: 3200 + Math.random() * 2400, pulses: 2 + Math.floor(Math.random() * 3),
        };
      } else if (chosen === 'comet' && !activeEvents.comet) {
        var goR = Math.random() < 0.65;
        activeEvents.comet = {
          x0: goR ? width * (0.08 + Math.random() * 0.30) : width * (0.62 + Math.random() * 0.28),
          y0: height * (0.06 + Math.random() * 0.20),
          dx: (goR ? 1 : -1) * width * (0.24 + Math.random() * 0.26),
          dy: height * (0.08 + Math.random() * 0.16),
          tailLen: 40 + Math.random() * 34,
          life: 0, maxLife: 22000 + Math.random() * 18000,
        };
      } else if (chosen === 'nova' && !activeEvents.nova) {
        activeEvents.nova = {
          x: width * (0.12 + Math.random() * 0.78),
          y: height * (0.06 + Math.random() * 0.58),
          rgb: Math.random() < 0.5 ? [210, 230, 255] : Math.random() < 0.5 ? [255, 224, 186] : [188, 242, 230],
          life: 0, maxLife: 4200 + Math.random() * 2800,
        };
      } else if (chosen === 'aurora' && !activeEvents.aurora) {
        activeEvents.aurora = {
          cx: width * (0.18 + Math.random() * 0.64),
          hue: Math.random() < 0.6 ? [64, 218, 178] : Math.random() < 0.5 ? [132, 118, 242] : [92, 198, 255],
          phase: Math.random() * Math.PI * 2,
          life: 0, maxLife: 12000 + Math.random() * 12000,
        };
      } else if (chosen === 'flurry') {
        var count = 2 + Math.floor(Math.random() * 2);
        for (var f = 0; f < count; f++) spawnMeteor(ecs, f * (280 + Math.random() * 480));
      }

      // Exponential randomized gap (sometimes quiet for 25s, occasionally lively within 6s)
      nextEventAt = elapsedMs + randExpMs(11500, 4800, 28000);
    }

    function drawSpaceEvents(dt, ecs) {
      maybeTriggerRandomSpaceEvent(ecs);

      if (activeEvents.satellite) {
        var s = activeEvents.satellite; s.life += dt; var p = s.life / s.maxLife;
        if (p >= 1) activeEvents.satellite = null;
        else {
          var sx = s.x0 + (s.x1 - s.x0) * p + pointer.x * 5;
          var sy = s.y0 + (s.y1 - s.y0) * p + Math.sin(p * Math.PI) * s.curve + pointer.y * 5 - smoothScrollY * 0.03;
          var ef = Math.min(1, Math.min(p / 0.12, (1 - p) / 0.14));
          var fd = Math.abs(p - s.flareAt), fl = fd < 0.10 ? Math.pow(1 - fd / 0.10, 2.4) : 0;
          if (fl > 0.05) {
            var gR = 3 + fl * 12, g = ctx.createRadialGradient(sx, sy, 0, sx, sy, gR);
            g.addColorStop(0, 'rgba(255,255,255,' + (fl * 0.72).toFixed(3) + ')');
            g.addColorStop(0.35, 'rgba(198,224,255,' + (fl * 0.28).toFixed(3) + ')');
            g.addColorStop(1, 'rgba(198,224,255,0)');
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, gR, 0, Math.PI * 2); ctx.fill();
            var spk = 4 + fl * 9; ctx.strokeStyle = 'rgba(255,255,255,' + (fl * 0.48).toFixed(3) + ')'; ctx.lineWidth = 0.6;
            ctx.beginPath(); ctx.moveTo(sx - spk, sy); ctx.lineTo(sx + spk, sy); ctx.moveTo(sx, sy - spk); ctx.lineTo(sx, sy + spk); ctx.stroke();
          }
          ctx.fillStyle = 'rgba(232,240,255,' + (ef * (0.58 + fl * 0.40)).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(sx, sy, 0.95 + fl * 0.75, 0, Math.PI * 2); ctx.fill();
        }
      }

      if (activeEvents.pulsar) {
        var pu = activeEvents.pulsar; pu.life += dt; var pp = pu.life / pu.maxLife;
        if (pp >= 1) activeEvents.pulsar = null;
        else {
          var cyc = (pp * pu.pulses) % 1, pf = cyc < 0.18 ? Math.sin((cyc / 0.18) * Math.PI) : 0;
          if (pf > 0.02) {
            var px = pu.x + pointer.x * 2.5, py = pu.y + pointer.y * 2.5 - smoothScrollY * 0.02, pr = 4 + pf * 8;
            var pg = ctx.createRadialGradient(px, py, 0, px, py, pr);
            pg.addColorStop(0, 'rgba(210,238,255,' + (pf * 0.72).toFixed(3) + ')');
            pg.addColorStop(0.4, 'rgba(128,196,255,' + (pf * 0.22).toFixed(3) + ')');
            pg.addColorStop(1, 'rgba(128,196,255,0)');
            ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,' + (pf * 0.88).toFixed(3) + ')';
            ctx.beginPath(); ctx.arc(px, py, 1.0 + pf * 0.55, 0, Math.PI * 2); ctx.fill();
          }
        }
      }

      if (activeEvents.comet) {
        var c = activeEvents.comet; c.life += dt; var cp = c.life / c.maxLife;
        if (cp >= 1) activeEvents.comet = null;
        else {
          var cx = c.x0 + c.dx * cp + pointer.x * 3.5, cy = c.y0 + c.dy * cp + pointer.y * 3.5 - smoothScrollY * 0.025;
          var cf = Math.sin(cp * Math.PI), tang = Math.atan2(0.42, c.dx >= 0 ? -1.0 : 1.0);
          var tx = cx + Math.cos(tang) * c.tailLen, ty = cy + Math.sin(tang) * c.tailLen;
          var tg = ctx.createLinearGradient(cx, cy, tx, ty);
          tg.addColorStop(0, 'rgba(176,242,238,' + (0.34 * cf).toFixed(3) + ')');
          tg.addColorStop(0.45, 'rgba(116,194,228,' + (0.14 * cf).toFixed(3) + ')');
          tg.addColorStop(1, 'rgba(116,194,228,0)');
          ctx.strokeStyle = tg; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tx, ty); ctx.stroke();
          var cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 6.5);
          cg.addColorStop(0, 'rgba(232,255,252,' + (0.80 * cf).toFixed(3) + ')');
          cg.addColorStop(0.42, 'rgba(142,226,232,' + (0.28 * cf).toFixed(3) + ')');
          cg.addColorStop(1, 'rgba(142,226,232,0)');
          ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(cx, cy, 6.5, 0, Math.PI * 2); ctx.fill();
        }
      }

      if (activeEvents.nova) {
        var n = activeEvents.nova; n.life += dt; var np = n.life / n.maxLife;
        if (np >= 1) activeEvents.nova = null;
        else {
          var ni = np < 0.28 ? Math.pow(np / 0.28, 1.8) : Math.pow(1 - (np - 0.28) / 0.72, 2.2);
          var nx = n.x + pointer.x * 2, ny = n.y + pointer.y * 2 - smoothScrollP * height * 0.08, nr = 3 + ni * 12;
          var ng = ctx.createRadialGradient(nx, ny, 0, nx, ny, nr);
          ng.addColorStop(0, 'rgba(255,255,255,' + (ni * 0.88).toFixed(3) + ')');
          ng.addColorStop(0.30, 'rgba(' + n.rgb[0] + ',' + n.rgb[1] + ',' + n.rgb[2] + ',' + (ni * 0.34).toFixed(3) + ')');
          ng.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = ng; ctx.beginPath(); ctx.arc(nx, ny, nr, 0, Math.PI * 2); ctx.fill();
        }
      }

      if (activeEvents.aurora) {
        var a = activeEvents.aurora; a.life += dt; var ap = a.life / a.maxLife;
        if (ap >= 1) activeEvents.aurora = null;
        else {
          var af = Math.sin(ap * Math.PI), ax = a.cx + Math.sin(elapsedMs * 0.0005 + a.phase) * 44, ay = height * 0.02, arx = Math.min(width * 0.36, 440);
          var ag = ctx.createRadialGradient(ax, ay, 8, ax, ay, arx);
          ag.addColorStop(0, 'rgba(' + a.hue[0] + ',' + a.hue[1] + ',' + a.hue[2] + ',' + (0.095 * af).toFixed(3) + ')');
          ag.addColorStop(0.5, 'rgba(' + a.hue[0] + ',' + a.hue[1] + ',' + a.hue[2] + ',' + (0.032 * af).toFixed(3) + ')');
          ag.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.save(); ctx.translate(ax, ay); ctx.scale(1, 0.32); ctx.translate(-ax, -ay);
          ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(ax, ay, arx, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
      }
    }

    function drawMeteorEffects(dt, ecs) {
      var boost = ecs.shower ? ecs.shower.boost : 1.0;
      var maxM = ecs.shower ? 3 : 2;
      if (elapsedMs >= nextMeteorAt && meteors.length < maxM) {
        spawnMeteor(ecs, 0);
        nextMeteorAt = elapsedMs + randExpMs(9200 / boost, 3200, 20000);
      }
      for (var ti = meteorTrains.length - 1; ti >= 0; ti--) {
        var tr = meteorTrains[ti]; tr.life += dt; var tp = tr.life / tr.maxLife;
        if (tp >= 1) { meteorTrains.splice(ti, 1); continue; }
        tr.driftX += dt * 0.0022; tr.driftY += dt * 0.0012;
        var ta = Math.pow(1 - tp, 1.8) * tr.baseAlpha, tm = tr.spec.mid, tt = tr.spec.tail;
        var trg = ctx.createLinearGradient(tr.x1 + tr.driftX, tr.y1 + tr.driftY, tr.x2 + tr.driftX * 0.4, tr.y2 + tr.driftY * 0.4);
        trg.addColorStop(0, 'rgba(' + tm[0] + ',' + tm[1] + ',' + tm[2] + ',' + ta.toFixed(3) + ')');
        trg.addColorStop(0.45, 'rgba(' + tt[0] + ',' + tt[1] + ',' + tt[2] + ',' + (ta * 0.55).toFixed(3) + ')');
        trg.addColorStop(1, 'rgba(' + tt[0] + ',' + tt[1] + ',' + tt[2] + ',0)');
        ctx.save(); ctx.strokeStyle = trg; ctx.lineWidth = tr.width * (1 + tp * 3.2); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(tr.x1 + tr.driftX, tr.y1 + tr.driftY); ctx.lineTo(tr.x2 + tr.driftX * 0.4, tr.y2 + tr.driftY * 0.4); ctx.stroke(); ctx.restore();
      }
      for (var i = meteors.length - 1; i >= 0; i--) {
        var m = meteors[i];
        if (m.delay > 0) { m.delay -= dt; continue; }
        m.life += dt; var mp = m.life / m.maxLife, drag = 1 - mp * 0.22;
        m.x += m.vx * drag * dt; m.y += m.vy * drag * dt;
        if (mp >= 1 || m.x < -200 || m.y > height + 200) {
          if (m.trainLeft) meteorTrains.push({ x1: m.x, y1: m.y, x2: m.startX, y2: m.startY, spec: m.spec, width: m.width * 1.1, baseAlpha: m.kind === 'bolide' ? 0.22 : 0.14, life: 0, maxLife: m.kind === 'bolide' ? 3600 : 2600, driftX: 0, driftY: 0 });
          meteors.splice(i, 1); continue;
        }
        var fade = Math.pow(Math.sin(mp * Math.PI), 0.72), fb = 0;
        if (m.kind === 'bolide' && m.flareAt > 0) {
          var md = Math.abs(mp - m.flareAt);
          if (md < 0.14) { fb = Math.pow(1 - md / 0.14, 2.2); fade = Math.min(1.25, fade + fb * 0.72); }
          if (!m.flared && mp >= m.flareAt) {
            m.flared = true;
            var sc = 3 + Math.floor(Math.random() * 3);
            for (var k = 0; k < sc; k++) {
              var sa = Math.atan2(m.vy, m.vx) + (Math.random() - 0.5) * 0.65, ss = Math.hypot(m.vx, m.vy) * (0.35 + Math.random() * 0.42);
              meteorSparks.push({ x: m.x, y: m.y, vx: Math.cos(sa) * ss, vy: Math.sin(sa) * ss, r: 0.75 + Math.random() * 0.8, rgb: k % 2 === 0 ? m.spec.head : m.spec.mid, life: 0, maxLife: 460 + Math.random() * 440 });
            }
          }
        }
        var mag = Math.hypot(m.vx, m.vy) || 1, tlen = m.len * (0.45 + 0.55 * Math.min(1, fade));
        var tx = m.x - (m.vx / mag) * tlen, ty = m.y - (m.vy / mag) * tlen;
        var hd = m.spec.head, mi = m.spec.mid, tl = m.spec.tail, ac = Math.min(1, fade);
        var og = ctx.createLinearGradient(m.x, m.y, tx, ty);
        og.addColorStop(0, 'rgba(' + mi[0] + ',' + mi[1] + ',' + mi[2] + ',' + (0.38 * ac).toFixed(3) + ')');
        og.addColorStop(0.35, 'rgba(' + tl[0] + ',' + tl[1] + ',' + tl[2] + ',' + (0.16 * ac).toFixed(3) + ')');
        og.addColorStop(1, 'rgba(' + tl[0] + ',' + tl[1] + ',' + tl[2] + ',0)');
        ctx.strokeStyle = og; ctx.lineWidth = m.width * (m.kind === 'bolide' ? 4.4 : 3.4); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(tx, ty); ctx.stroke();

        var cg = ctx.createLinearGradient(m.x, m.y, tx, ty);
        cg.addColorStop(0, 'rgba(' + hd[0] + ',' + hd[1] + ',' + hd[2] + ',' + (0.96 * ac).toFixed(3) + ')');
        cg.addColorStop(0.22, 'rgba(' + mi[0] + ',' + mi[1] + ',' + mi[2] + ',' + (0.66 * ac).toFixed(3) + ')');
        cg.addColorStop(0.62, 'rgba(' + tl[0] + ',' + tl[1] + ',' + tl[2] + ',' + (0.22 * ac).toFixed(3) + ')');
        cg.addColorStop(1, 'rgba(' + tl[0] + ',' + tl[1] + ',' + tl[2] + ',0)');
        ctx.strokeStyle = cg; ctx.lineWidth = m.width;
        ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(tx, ty); ctx.stroke();

        var cr = m.width * (2.6 + fb * 6.5), cmg = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, cr);
        cmg.addColorStop(0, 'rgba(255,255,255,' + (0.95 * ac).toFixed(3) + ')');
        cmg.addColorStop(0.32, 'rgba(' + mi[0] + ',' + mi[1] + ',' + mi[2] + ',' + ((0.36 + fb * 0.42) * ac).toFixed(3) + ')');
        cmg.addColorStop(1, 'rgba(' + mi[0] + ',' + mi[1] + ',' + mi[2] + ',0)');
        ctx.fillStyle = cmg; ctx.beginPath(); ctx.arc(m.x, m.y, cr, 0, Math.PI * 2); ctx.fill();
      }
      for (var si = meteorSparks.length - 1; si >= 0; si--) {
        var spk = meteorSparks[si]; spk.life += dt; var sp2 = spk.life / spk.maxLife;
        if (sp2 >= 1) { meteorSparks.splice(si, 1); continue; }
        spk.vx *= Math.pow(0.96, dt / 16); spk.vy = spk.vy * Math.pow(0.96, dt / 16) + 0.00018 * dt;
        spk.x += spk.vx * dt; spk.y += spk.vy * dt;
        ctx.fillStyle = 'rgba(' + spk.rgb[0] + ',' + spk.rgb[1] + ',' + spk.rgb[2] + ',' + (Math.pow(1 - sp2, 1.5) * 0.85).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(spk.x, spk.y, spk.r * (1 - sp2 * 0.4), 0, Math.PI * 2); ctx.fill();
      }
    }

    function renderFrame(dt) {
      if (!isDarkFn()) { ctx.clearRect(0, 0, width, height); return; }
      var now = new Date();
      var ecs = getEarthClockState(now);
      // Rebuild offscreen Earth cache every ~10 minutes or on resize/season shift
      var key = width + 'x' + height + ':' + ecs.dayOfYear + ':' + Math.floor(ecs.hour * 6);
      if (key !== earthCacheKey) {
        buildEarthLayer(ecs);
        updateHorizonMood(ecs);
        earthCacheKey = key;
      }

      ctx.clearRect(0, 0, width, height);
      pointer.x += (pointer.tx - pointer.x) * 0.08;
      pointer.y += (pointer.ty - pointer.y) * 0.08;
      smoothScrollY += (lastScrollY - smoothScrollY) * 0.14;
      var sp = getScrollProgress();
      if (dt === 0) smoothScrollP = sp.p;
      else smoothScrollP += (sp.p - smoothScrollP) * 0.10;
      if (Math.abs(smoothScrollP - (renderFrame._lastMoodP || -1)) > 0.015) {
        updateHorizonMood(ecs, smoothScrollP);
        renderFrame._lastMoodP = smoothScrollP;
      }
      elapsedMs += dt;

      // Real annual + 24h continuous sidereal rotation
      var sidereal = (ecs.yearFrac * Math.PI * 2) * 0.25 + ecs.dayFrac * Math.PI * 2 * 0.06;
      var cosA = Math.cos(sidereal), sinA = Math.sin(sidereal);
      var poleX = width * 0.82, poleY = height * 0.12;
      var starVis = 0.72 + ecs.nightFactor * 0.28;

      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        if (dt > 0) {
          s.x += s.vx * dt; s.y += s.vy * dt;
          if (s.x < -8) s.x = width + 8; if (s.x > width + 8) s.x = -8;
          if (s.y < -8) s.y = height + 8; if (s.y > height + 8) s.y = -8;
        }
        var dx = s.x - poleX, dy = s.y - poleY;
        var rx = poleX + dx * cosA - dy * sinA, ry = poleY + dx * sinA + dy * cosA;
        var pf = s.layer === 3 ? 12 : s.layer === 2 ? 5.5 : 2.0;
        var pitchOffset = s.layer === 3 ? height * 0.14 : s.layer === 2 ? height * 0.08 : height * 0.035;
        var sx = rx + pointer.x * pf;
        var sy = (ry + pointer.y * pf - smoothScrollP * pitchOffset) % height;
        if (sy < 0) sy += height;
        var tw = 1 - s.twinkleAmp + s.twinkleAmp * (0.5 + 0.5 * Math.sin(s.twinklePhase + elapsedMs * s.twinkleSpeed));
        var al = Math.max(0.04, Math.min(1, s.baseAlpha * tw * starVis));
        if (s.isHero) {
          var ds = s.radius * 18;
          ctx.globalAlpha = al; ctx.drawImage(heroSprites[s.colorIdx], sx - ds / 2, sy - ds / 2, ds, ds); ctx.globalAlpha = 1;
        } else {
          var rgb = DARK_PALETTE[s.colorIdx];
          ctx.fillStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + al.toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(sx, sy, s.radius, 0, Math.PI * 2); ctx.fill();
        }
      }

      drawVisiblePlanets(ecs);
      if (!reducedMotion && dt > 0) {
        drawSpaceEvents(dt, ecs);
        drawMeteorEffects(dt, ecs);
      }
      drawEarthFromOrbit(ecs);
    }

    function loop(ts) {
      if (disposed || document.hidden || !isDarkFn()) { rafId = 0; return; }
      var dt = lastTs ? Math.min(40, Math.max(0, ts - lastTs)) : 16.67;
      lastTs = ts;
      renderFrame(dt);
      rafId = requestAnimationFrame(loop);
    }

    var hasSnappedScroll = false;
    function start() {
      if (!hasSnappedScroll && height > 0) {
        smoothScrollP = getScrollProgress().p;
        currentApexRatio = computeApexRatio(smoothScrollP, getEarthClockState(new Date()));
        hasSnappedScroll = true;
      }
      updateHorizonMood(getEarthClockState(new Date()), smoothScrollP);
      if (disposed || !isDarkFn()) {
        if (rafId) cancelAnimationFrame(rafId); rafId = 0; ctx.clearRect(0, 0, width, height); return;
      }
      if (reducedMotion) { renderFrame(0); return; }
      if (!rafId && !document.hidden) { lastTs = 0; rafId = requestAnimationFrame(loop); }
    }

    global.__monitorSkyState = function () {
      var ecs = getEarthClockState(new Date());
      var sp = getScrollProgress();
      var ratio = computeApexRatio(smoothScrollP, ecs);
      return {
        season: ecs.season,
        phase: ecs.phaseName,
        hour: Number(ecs.hour.toFixed(2)),
        dayOfYear: ecs.dayOfYear,
        daylight: Number(ecs.daylight.toFixed(2)),
        shower: ecs.shower ? ecs.shower.name : null,
        scrollProgress: Number(smoothScrollP.toFixed(3)),
        targetScrollProgress: Number(sp.p.toFixed(3)),
        earthVisiblePct: Number((Math.max(0, ratio) * 100).toFixed(1)),
      };
    };

    var resizeTimer = null;
    var onResize = function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 160); };
    var onScroll = function () { lastScrollY = window.scrollY || 0; };
    var onPointer = function (e) { pointer.tx = (e.clientX / Math.max(1, width) - 0.5) * 2; pointer.ty = (e.clientY / Math.max(1, height) - 0.5) * 2; };
    var onOrient = function (e) {
      if (e.gamma == null || e.beta == null) return;
      pointer.tx = Math.max(-1, Math.min(1, e.gamma / 28));
      pointer.ty = Math.max(-1, Math.min(1, (e.beta - 38) / 28));
    };
    var onVis = function () { if (document.hidden) { if (rafId) cancelAnimationFrame(rafId); rafId = 0; } else start(); };

    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, { passive: true });
    if (finePointer && !reducedMotion) window.addEventListener('pointermove', onPointer, { passive: true });
    else if (!reducedMotion && 'DeviceOrientationEvent' in window && typeof DeviceOrientationEvent.requestPermission !== 'function') {
      window.addEventListener('deviceorientation', onOrient, { passive: true });
    }
    document.addEventListener('visibilitychange', onVis);

    var mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(start) : null;
    if (mo) mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });

    resize();
    start();

    return {
      sync: start,
      destroy: function () {
        disposed = true;
        if (rafId) cancelAnimationFrame(rafId);
        clearTimeout(resizeTimer);
        window.removeEventListener('resize', onResize);
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('pointermove', onPointer);
        window.removeEventListener('deviceorientation', onOrient);
        document.removeEventListener('visibilitychange', onVis);
        if (mo) mo.disconnect();
      }
    };
  }

  global.initCosmosV136 = initCosmosV136;
})(window);
