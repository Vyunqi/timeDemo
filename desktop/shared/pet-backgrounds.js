/* timeDemo 无边框桌宠 · 紧凑宽幅像素场景 + 可交互物件注册表（UMD，零 DOM 依赖，Node 可测）
 *
 * 规范（v2.0 紧凑宽幅）：
 *   1. 统一逻辑网格 116×36，固定 CSS 画布 232×72（2 CSS px / 逻辑 px），宠物视觉 48×48 CSS；
 *   2. 5 档首期背景全部免费：奶油迷你书桌 / 暖阳窗台小窝 / 星空夜灯露台 / 抹茶竹林小院 / 纯净无背景；
 *   3. 零外链图片、零字体：仅整数坐标 ctx.fillRect；严禁 #000000 纯黑；
 *   4. 所有绘制像素、物件微动画像素与 prop 点击热区 100% 落在自身阶梯 hitRects 并集内
 *      （SetWindowRgn 同时裁剪绘制与命中）；
 *   5. 4 款场景各 3 个 props（共 12 个物件），预留 tags/unlockSource/priceCoins 等商店元数据；
 *   6. 新增背景/物件只需追加定义，无需修改 Rust 菜单代码。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroPetBackgrounds = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SCHEMA_VERSION = 2;
  const CANVAS_WIDTH = 116;
  const CANVAS_HEIGHT = 36;
  const FOOT_ROW = 28;
  const STAGE_OFFSET_X = 0;
  const STAGE_OFFSET_Y = 0;
  const DEFAULT_FOOT_ROW = FOOT_ROW;
  const DEFAULT_BACKGROUND_ID = 'creamDesk';
  const ID_PATTERN = /^[a-z][a-zA-Z0-9_-]{0,23}$/;
  const HEX_PATTERN = /^#[0-9A-Fa-f]{6}$/;
  const MODES = Object.freeze(['focus', 'shortBreak', 'longBreak']);
  const ALLOWED_PROP_MODES = Object.freeze(['idle', 'shortBreak']);
  const PROP_ANIM_KINDS = Object.freeze([
    'lampGlow',
    'steamRise',
    'plantWiggle',
    'cloudDrift',
    'basketBounce',
    'lanternSway',
    'starTwinkle',
    'jarGlow',
    'bambooRustle',
  ]);

  const BACKGROUND_ORDER = Object.freeze([
    'creamDesk',
    'windowNook',
    'starryBalcony',
    'bambooGarden',
    'none',
    'skyHorizon',
  ]);

  function freezeProps(list) {
    return Object.freeze(
      list.map(function (prop) {
        return Object.freeze({
          id: prop.id,
          name: prop.name,
          x: prop.x,
          y: prop.y,
          width: prop.width,
          height: prop.height,
          standX: prop.standX,
          facing: prop.facing,
          poses: Object.freeze(prop.poses.slice()),
          emote: prop.emote,
          lines: Object.freeze(prop.lines.slice()),
          durationSec: prop.durationSec,
          propAnimKind: prop.propAnimKind,
          allowedModes: Object.freeze(prop.allowedModes.slice()),
          cooldownSec: prop.cooldownSec,
          weight: prop.weight,
          clickable: prop.clickable !== false,
        });
      })
    );
  }

  function px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function pointInRects(x, y, rects) {
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return true;
    }
    return false;
  }

  function fillSteppedShell(ctx, rects, fillColor, outlineColor) {
    for (let i = 0; i < rects.length; i++) {
      px(ctx, rects[i].x, rects[i].y, rects[i].w, rects[i].h, fillColor);
    }
    ctx.fillStyle = outlineColor;
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      for (let y = r.y; y < r.y + r.h; y++) {
        for (let x = r.x; x < r.x + r.w; x++) {
          const edge =
            !pointInRects(x - 1, y, rects) ||
            !pointInRects(x + 1, y, rects) ||
            !pointInRects(x, y - 1, rects) ||
            !pointInRects(x, y + 1, rects);
          if (edge) ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  function animPhase(state, propId) {
    const a = state && state.propAnim;
    if (!a || a.propId !== propId || state.reducedMotion) return -1;
    return Math.floor(a.elapsed * 4) % 2; // 0 或 1 交替脉冲（4Hz 像素微动画）
  }

  function rectCoveredByRects(x, y, w, h, rects) {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) {
        if (!pointInRects(xx, yy, rects)) return false;
      }
    }
    return true;
  }

  const CREAM_RECTS = Object.freeze([
    Object.freeze({ x: 26, y: 2, w: 64, h: 4 }),
    Object.freeze({ x: 14, y: 6, w: 88, h: 5 }),
    Object.freeze({ x: 6, y: 11, w: 104, h: 17 }),
    Object.freeze({ x: 2, y: 28, w: 112, h: 6 }),
    Object.freeze({ x: 8, y: 34, w: 100, h: 2 }),
  ]);

  const WINDOW_RECTS = Object.freeze([
    Object.freeze({ x: 18, y: 1, w: 44, h: 4 }),
    Object.freeze({ x: 10, y: 5, w: 62, h: 5 }),
    Object.freeze({ x: 6, y: 10, w: 104, h: 18 }),
    Object.freeze({ x: 2, y: 28, w: 112, h: 6 }),
    Object.freeze({ x: 8, y: 34, w: 100, h: 2 }),
  ]);

  const STARRY_RECTS = Object.freeze([
    Object.freeze({ x: 24, y: 2, w: 68, h: 4 }),
    Object.freeze({ x: 12, y: 6, w: 92, h: 5 }),
    Object.freeze({ x: 5, y: 11, w: 106, h: 17 }),
    Object.freeze({ x: 2, y: 28, w: 112, h: 6 }),
    Object.freeze({ x: 6, y: 34, w: 104, h: 2 }),
  ]);

  const BAMBOO_RECTS = Object.freeze([
    Object.freeze({ x: 8, y: 2, w: 28, h: 9 }),
    Object.freeze({ x: 78, y: 3, w: 28, h: 8 }),
    Object.freeze({ x: 5, y: 11, w: 106, h: 17 }),
    Object.freeze({ x: 2, y: 28, w: 112, h: 6 }),
    Object.freeze({ x: 7, y: 34, w: 102, h: 2 }),
  ]);

  /* 晴雨观景台（付费限定动态场景）：5 块 100% 静态阶梯 hitRects，外围四角保持透明穿透 */
  const SKY_HORIZON_RECTS = Object.freeze([
    Object.freeze({ x: 22, y: 2, w: 72, h: 4 }),
    Object.freeze({ x: 12, y: 6, w: 92, h: 5 }),
    Object.freeze({ x: 5, y: 11, w: 106, h: 17 }),
    Object.freeze({ x: 2, y: 28, w: 112, h: 6 }),
    Object.freeze({ x: 6, y: 34, w: 104, h: 2 }),
  ]);

  const SKY_HORIZON_PROPS = Object.freeze([
    Object.freeze({
      id: 'weatherChime', name: '晴雨风铃', x: 8, y: 11, width: 12, height: 16,
      standX: 20, facing: -1, poses: ['peekL', 'petHappy'], emote: 'note',
      lines: ['叮铃铃~拨动晴雨风铃，听风声和云朵唱歌~'],
      durationSec: 2.6, propAnimKind: 'lanternSway', allowedModes: ['idle', 'shortBreak'],
      cooldownSec: 16, weight: 1, clickable: true,
    }),
    Object.freeze({
      id: 'skyLantern', name: '暖光气象灯', x: 62, y: 12, width: 22, height: 15,
      standX: 46, facing: 1, poses: ['sit', 'peekR'], emote: 'star',
      lines: ['靠在观景木栏边看天色流转，暖灯亮得好温柔~'],
      durationSec: 2.8, propAnimKind: 'starTwinkle', allowedModes: ['idle', 'shortBreak'],
      cooldownSec: 16, weight: 1, clickable: true,
    }),
    Object.freeze({
      id: 'rainSaucerPlant', name: '檐下雨露盆栽', x: 94, y: 13, width: 14, height: 15,
      standX: 72, facing: 1, poses: ['peekR', 'petHappy'], emote: 'heart',
      lines: ['轻轻碰了碰檐下小盆栽，接住一颗亮晶晶的小露珠~'],
      durationSec: 2.5, propAnimKind: 'plantWiggle', allowedModes: ['idle', 'shortBreak'],
      cooldownSec: 16, weight: 1, clickable: true,
    }),
  ]);

  /* 动态场景的静态锚定色板（供 validateBackground 结构与纯黑校验；实际绘制由昼夜/天气引擎逐帧插值） */
  const SKY_HORIZON_PALETTE = Object.freeze({
    focus: Object.freeze({
      outline: '#5A392B', skyTop: '#72BCEB', skyMid: '#A8DCF8', skyLow: '#E5F7FF',
      cloudLit: '#FFFFFF', woodMid: '#E3B68D', deckTop: '#ECC59F', leaf: '#62B370', pot: '#D17F5A',
    }),
    shortBreak: Object.freeze({
      outline: '#3D4C63', skyTop: '#3C4678', skyMid: '#6A6596', skyLow: '#B88296',
      cloudLit: '#B893A8', woodMid: '#825B4A', deckTop: '#8E6753', leaf: '#52856C', pot: '#AB674E',
    }),
    longBreak: Object.freeze({
      outline: '#2A2F48', skyTop: '#212A48', skyMid: '#2D395E', skyLow: '#3F4E7A',
      cloudLit: '#5A6C96', woodMid: '#725140', deckTop: '#7B5946', leaf: '#4E7D68', pot: '#9C624A',
    }),
  });

  function getWeatherEngine() {
    try {
      if (
        typeof globalThis !== 'undefined' &&
        globalThis.PomodoroPetPixels &&
        globalThis.PomodoroPetPixels.WeatherEngine
      ) {
        return globalThis.PomodoroPetPixels.WeatherEngine;
      }
    } catch (error) {
      /* 忽略 */
    }
    if (typeof require === 'function') {
      try {
        const pixels = require('../../src/pet-pixels.js');
        if (pixels && pixels.WeatherEngine) return pixels.WeatherEngine;
      } catch (error) {
        /* 忽略 */
      }
    }
    return null;
  }

  const PET_BACKGROUNDS = Object.freeze({
    /* 1. 奶油迷你书桌（116×36，默认） */
    creamDesk: Object.freeze({
      id: 'creamDesk',
      name: '奶油迷你书桌',
      subtitle: '宽暖木桌 · 台灯/热茶/小盆栽',
      kind: 'scene',
      tags: Object.freeze(['classic', 'cozy']),
      unlockSource: 'builtin',
      priceCoins: 0,
      unlockLabel: '',
      defaultUnlocked: true,
      canvasSize: Object.freeze({ width: CANVAS_WIDTH, height: CANVAS_HEIGHT }),
      footRow: FOOT_ROW,
      walkBounds: Object.freeze({ minX: 4, maxX: 88, footRow: FOOT_ROW }),
      hitPadding: 1,
      hitRects: CREAM_RECTS,
      reducedMotionSafe: true,
      props: freezeProps([
        {
          id: 'deskLamp', name: '暖光小台灯', x: 8, y: 11, width: 10, height: 17,
          standX: 18, facing: -1, poses: ['peekL', 'petHappy'], emote: 'star',
          lines: ['啪嗒拨亮暖光小台灯，桌面暖烘烘的~'],
          durationSec: 2.6, propAnimKind: 'lampGlow', allowedModes: ['idle', 'shortBreak'],
          cooldownSec: 16, weight: 1, clickable: true,
        },
        {
          id: 'teaCup', name: '热气小茶杯', x: 84, y: 20, width: 8, height: 8,
          standX: 60, facing: 1, poses: ['sit', 'petHappy'], emote: 'note',
          lines: ['凑近闻了闻热茶香气，呼~好治愈'],
          durationSec: 2.5, propAnimKind: 'steamRise', allowedModes: ['idle', 'shortBreak'],
          cooldownSec: 16, weight: 1, clickable: true,
        },
        {
          id: 'miniPlant', name: '嫩绿小盆栽', x: 96, y: 14, width: 12, height: 14,
          standX: 72, facing: 1, poses: ['peekR', 'petHappy'], emote: 'heart',
          lines: ['轻轻碰了碰小盆栽，嫩叶跟着晃了晃~'],
          durationSec: 2.5, propAnimKind: 'plantWiggle', allowedModes: ['idle', 'shortBreak'],
          cooldownSec: 16, weight: 1, clickable: true,
        },
      ]),
      palette: Object.freeze({
        focus: Object.freeze({
          outline: '#5A392B', wall: '#FFF7EE', wallShade: '#F6E7D7',
          winSky: '#FFEBD4', winFrame: '#D8A984', winHi: '#FFFBF5',
          deskTop: '#E9C5A3', deskFront: '#D4A17A', deskEdge: '#C28A62', deskHi: '#F6E0C6',
          lampShade: '#E06452', lampStem: '#8B6552', lampGlow: '#FFF1B8', lampHalo: '#FDE5C6',
          cup: '#FFFDF8', tea: '#D98E54', steam: '#FFFFFF',
          book1: '#D96B59', book2: '#F2C572', page: '#FFFDF8',
          pot: '#C97A57', leaf: '#6BB373', leafHi: '#95D698',
        }),
        shortBreak: Object.freeze({
          outline: '#455A50', wall: '#F2FAF6', wallShade: '#E1F2EA',
          winSky: '#D5F2E6', winFrame: '#9FC7B3', winHi: '#F7FFFB',
          deskTop: '#D2E5CA', deskFront: '#B3CFA9', deskEdge: '#96B88D', deskHi: '#E6F2E0',
          lampShade: '#3E9C77', lampStem: '#6C7A72', lampGlow: '#E9FBD8', lampHalo: '#DCF3E8',
          cup: '#FFFDF8', tea: '#74B888', steam: '#FFFFFF',
          book1: '#4D9E7D', book2: '#F2CA7B', page: '#FFFDF8',
          pot: '#D08962', leaf: '#4D9E6E', leafHi: '#7CCB99',
        }),
        longBreak: Object.freeze({
          outline: '#3D4C63', wall: '#F0F5FC', wallShade: '#E0EBF7',
          winSky: '#C7DAF2', winFrame: '#97B1D4', winHi: '#F5F9FF',
          deskTop: '#D2DDEC', deskFront: '#B4C5DC', deskEdge: '#96ACC9', deskHi: '#E6EEF8',
          lampShade: '#5A85C0', lampStem: '#64748B', lampGlow: '#FCE8B6', lampHalo: '#E1EAF7',
          cup: '#FFFDF8', tea: '#7A9AC8', steam: '#F5F9FF',
          book1: '#5E88C2', book2: '#E9C682', page: '#FFFDF8',
          pot: '#B98268', leaf: '#5C9882', leafHi: '#85C0AA',
        }),
      }),
      drawBackdrop(ctx, state) {
        const p = this.palette[state.mode] || this.palette.focus;
        fillSteppedShell(ctx, this.hitRects, p.wall, p.outline);
        px(ctx, 7, 21, 102, 7, p.wallShade);
        // 居中舒展暖光小窗
        px(ctx, 36, 5, 44, 15, p.winFrame);
        px(ctx, 38, 6, 40, 13, p.winSky);
        px(ctx, 40, 7, 12, 5, p.winHi);
        px(ctx, 57, 6, 2, 13, p.winFrame);
        px(ctx, 38, 12, 40, 1, p.winFrame);
        // 物件 1：左侧暖光小台灯 (x=8..17, y=11..27)
        const lampP = animPhase(state, 'deskLamp');
        const lampLit =
          lampP === 1 ||
          (!state.reducedMotion && state.mode === 'focus' && Math.floor(state.time * 1.5) % 2 === 1);
        px(ctx, 8, 17, 10, 10, lampP >= 0 ? p.lampGlow : lampLit ? p.lampHalo : p.wallShade);
        if (lampP === 1) px(ctx, 11, 12, 4, 1, p.lampGlow);
        px(ctx, 10, 13, 6, 4, p.lampShade);
        px(ctx, 11, 17, 4, 1, p.lampGlow);
        px(ctx, 12, 18, 2, 8, p.lampStem);
        px(ctx, 10, 26, 6, 2, p.lampStem);
        // 装饰书堆 (x=72..82)
        px(ctx, 72, 25, 10, 3, p.book1);
        px(ctx, 73, 26, 8, 1, p.page);
        px(ctx, 74, 22, 7, 3, p.book2);
        px(ctx, 75, 23, 5, 1, p.page);
        // 物件 2：热气小茶杯 (x=84..91, y=20..27)
        const steamP = animPhase(state, 'teaCup');
        px(ctx, 85, 23, 5, 5, p.cup);
        px(ctx, 90, 24, 2, 3, p.cup);
        px(ctx, 86, 23, 3, 1, p.tea);
        if (steamP >= 0) {
          px(ctx, 86 + steamP, 20, 1, 2, p.steam);
          px(ctx, 88 - steamP, 21, 1, 2, p.steam);
        } else if (!state.reducedMotion && Math.floor(state.time * 1.2) % 2 === 0) {
          px(ctx, 87, 21, 1, 1, p.steam);
        }
        // 物件 3：右侧嫩绿小盆栽 (x=96..107, y=14..27)
        const plantP = animPhase(state, 'miniPlant');
        const sway = plantP === 1 ? 1 : 0;
        px(ctx, 99, 23, 6, 5, p.pot);
        px(ctx, 98, 22, 8, 1, p.outline);
        px(ctx, 100 + sway, 17, 4, 5, p.leaf);
        px(ctx, 97 + sway, 19, 3, 2, p.leafHi);
        px(ctx, 104 - sway, 18, 3, 3, p.leaf);
        px(ctx, 101 + sway, 15, 2, 2, p.leafHi);
        // 桌面顶面（行 28..31）
        px(ctx, 3, 28, 110, 4, p.deskTop);
        px(ctx, 3, 28, 110, 1, p.deskHi);
        px(ctx, 12, 34, 4, 1, p.outline);
        px(ctx, 100, 34, 4, 1, p.outline);
      },
      drawForeground(ctx, state) {
        const p = this.palette[state.mode] || this.palette.focus;
        px(ctx, 3, 32, 110, 1, p.deskFront);
        px(ctx, 4, 33, 108, 1, p.deskEdge);
        px(ctx, 105, 28, 2, 2, p.leaf);
      },
    }),

    /* 2. 暖阳窗台小窝（116×36） */
    windowNook: Object.freeze({
      id: 'windowNook',
      name: '暖阳窗台小窝',
      subtitle: '宽幅飘窗 · 飘云/毛线篮/多肉',
      kind: 'scene',
      tags: Object.freeze(['daylight', 'healing']),
      unlockSource: 'builtin',
      priceCoins: 0,
      unlockLabel: '',
      defaultUnlocked: true,
      canvasSize: Object.freeze({ width: CANVAS_WIDTH, height: CANVAS_HEIGHT }),
      footRow: FOOT_ROW,
      walkBounds: Object.freeze({ minX: 4, maxX: 88, footRow: FOOT_ROW }),
      hitPadding: 1,
      hitRects: WINDOW_RECTS,
      reducedMotionSafe: true,
      props: freezeProps([
        {
          id: 'sunWindow', name: '圆拱阳光窗', x: 16, y: 6, width: 46, height: 18,
          standX: 26, facing: -1, poses: ['peekL', 'sit'], emote: 'heart',
          lines: ['趴在暖阳窗边数着飘过的像素白云~'],
          durationSec: 2.8, propAnimKind: 'cloudDrift', allowedModes: ['idle', 'shortBreak'],
          cooldownSec: 16, weight: 1, clickable: true,
        },
        {
          id: 'yarnBasket', name: '软萌毛线篮', x: 82, y: 19, width: 11, height: 9,
          standX: 58, facing: 1, poses: ['petSquish', 'petHappy'], emote: 'exclaim',
          lines: ['拨了拨软乎乎的毛线球，滚来滚去~'],
          durationSec: 2.5, propAnimKind: 'basketBounce', allowedModes: ['idle', 'shortBreak'],
          cooldownSec: 16, weight: 1, clickable: true,
        },
        {
          id: 'succulent', name: '窗台小多肉', x: 97, y: 16, width: 10, height: 12,
          standX: 73, facing: 1, poses: ['peekR', 'petHappy'], emote: 'note',
          lines: ['给圆滚滚的小多肉点了个赞~'],
          durationSec: 2.4, propAnimKind: 'plantWiggle', allowedModes: ['idle', 'shortBreak'],
          cooldownSec: 16, weight: 1, clickable: true,
        },
      ]),
      palette: Object.freeze({
        focus: Object.freeze({
          outline: '#5A392B', wall: '#FDF2E6', frame: '#C98F62', frameHi: '#E6B98E', frameDark: '#9E6842',
          skyTop: '#CFE8F9', skyBot: '#FFF5E1', cloud: '#FFFDF8', sun: '#FFE28A',
          curtain: '#FBF0E4', curtainShade: '#E9D2BC',
          sillTop: '#F0D4B4', sillFront: '#D3A67C', sillDark: '#B3835B',
          cushion: '#F4A99A', cushionHi: '#FCCAC0',
          basket: '#D29B6B', yarn1: '#E67A72', yarn2: '#F6C453',
          pot: '#D1825C', leaf: '#6AB87A', leafHi: '#9EE0A6',
        }),
        shortBreak: Object.freeze({
          outline: '#42594E', wall: '#EEF8F2', frame: '#98BC9F', frameHi: '#C4DFC7', frameDark: '#729A7A',
          skyTop: '#BCECE2', skyBot: '#F2FCF6', cloud: '#FFFFFF', sun: '#FFF0A8',
          curtain: '#F4FCF8', curtainShade: '#D4EAE0',
          sillTop: '#E2EEDB', sillFront: '#BBD2B2', sillDark: '#98B48E',
          cushion: '#7BC4A4', cushionHi: '#A8DFC6',
          basket: '#B6A37E', yarn1: '#53A683', yarn2: '#F2CA7B',
          pot: '#D38B63', leaf: '#4D9E6E', leafHi: '#85D4A0',
        }),
        longBreak: Object.freeze({
          outline: '#453B57', wall: '#F0EAF6', frame: '#9A85A8', frameHi: '#C2B0D0', frameDark: '#756284',
          skyTop: '#7D8CC4', skyBot: '#F7C6B5', cloud: '#FDE6DE', sun: '#FFF0B8',
          curtain: '#F4EDF8', curtainShade: '#D7CAE2',
          sillTop: '#E3D9EB', sillFront: '#BFB0CE', sillDark: '#9B8AAE',
          cushion: '#9AAAD8', cushionHi: '#C2CEF0',
          basket: '#A492AD', yarn1: '#8697CE', yarn2: '#F2C088',
          pot: '#B87F72', leaf: '#649894', leafHi: '#93C4BF',
        }),
      }),
      drawBackdrop(ctx, state) {
        const p = this.palette[state.mode] || this.palette.focus;
        fillSteppedShell(ctx, this.hitRects, p.wall, p.outline);
        // 物件 1：左侧大圆拱暖阳窗 (x=14..64, y=3..24)
        px(ctx, 20, 2, 40, 4, p.frame);
        px(ctx, 14, 6, 52, 18, p.frame);
        px(ctx, 22, 3, 36, 4, p.skyTop);
        px(ctx, 16, 7, 48, 9, p.skyTop);
        px(ctx, 16, 16, 48, 7, p.skyBot);
        px(ctx, 54, 8, 5, 4, p.sun);
        const winP = animPhase(state, 'sunWindow');
        const speed = winP >= 0 ? 3.2 : 1.0;
        const drift = state.reducedMotion ? 0 : Math.floor(state.time * speed) % 20;
        px(ctx, 18 + drift, 10, 8, 2, p.cloud);
        px(ctx, 20 + drift, 9, 4, 1, p.cloud);
        px(ctx, 42 - Math.floor(drift * 0.5), 14, 9, 2, p.cloud);
        px(ctx, 39, 4, 2, 19, p.frame);
        px(ctx, 16, 14, 48, 1, p.frame);
        // 窗帘
        px(ctx, 12, 7, 4, 19, p.curtain);
        px(ctx, 15, 7, 1, 12, p.curtainShade);
        px(ctx, 64, 7, 4, 19, p.curtain);
        px(ctx, 63, 7, 1, 12, p.curtainShade);
        // 物件 2：软萌毛线篮 (x=82..92, y=19..27)
        const bP = animPhase(state, 'yarnBasket');
        const hop = bP === 1 ? -1 : 0;
        px(ctx, 83, 23, 9, 5, p.basket);
        px(ctx, 82, 23, 11, 1, p.frameDark);
        px(ctx, 84, 20 + hop, 4, 3, p.yarn1);
        px(ctx, 88, 21 - hop, 3, 2, p.yarn2);
        // 物件 3：窗台小多肉 (x=97..106, y=16..27)
        const sP = animPhase(state, 'succulent');
        const sw = sP === 1 ? 1 : 0;
        px(ctx, 99, 23, 6, 5, p.pot);
        px(ctx, 98 + sw, 20, 8, 3, p.leaf);
        px(ctx, 100 + sw, 18, 4, 2, p.leafHi);
        // 飘窗台面 + 长软坐垫
        px(ctx, 3, 28, 110, 4, p.sillTop);
        px(ctx, 14, 28, 64, 3, p.cushion);
        px(ctx, 16, 28, 60, 1, p.cushionHi);
        px(ctx, 14, 34, 6, 1, p.frameDark);
        px(ctx, 96, 34, 6, 1, p.frameDark);
      },
      drawForeground(ctx, state) {
        const p = this.palette[state.mode] || this.palette.focus;
        px(ctx, 3, 32, 110, 1, p.sillFront);
        px(ctx, 4, 33, 108, 1, p.sillDark);
      },
    }),

    /* 3. 星空夜灯露台（116×36） */
    starryBalcony: Object.freeze({
      id: 'starryBalcony',
      name: '星空夜灯露台',
      subtitle: '宽幅星夜 · 挂灯/观星栏/星愿瓶',
      kind: 'scene',
      tags: Object.freeze(['night', 'dark-ide']),
      unlockSource: 'builtin',
      priceCoins: 0,
      unlockLabel: '',
      defaultUnlocked: true,
      canvasSize: Object.freeze({ width: CANVAS_WIDTH, height: CANVAS_HEIGHT }),
      footRow: FOOT_ROW,
      walkBounds: Object.freeze({ minX: 4, maxX: 88, footRow: FOOT_ROW }),
      hitPadding: 1,
      hitRects: STARRY_RECTS,
      reducedMotionSafe: true,
      props: freezeProps([
        {
          id: 'warmLantern', name: '暖黄小挂灯', x: 8, y: 12, width: 10, height: 15,
          standX: 19, facing: -1, poses: ['peekL', 'petHappy'], emote: 'star',
          lines: ['暖黄小挂灯随晚风轻轻晃呀晃~'],
          durationSec: 2.6, propAnimKind: 'lanternSway', allowedModes: ['idle', 'shortBreak'],
          cooldownSec: 16, weight: 1, clickable: true,
        },
        {
          id: 'moonRail', name: '星空观景栏', x: 42, y: 10, width: 32, height: 16,
          standX: 46, facing: 1, poses: ['sit', 'peekR'], emote: 'heart',
          lines: ['靠在露台木栏边抬头看星星眨眼~'],
          durationSec: 2.8, propAnimKind: 'starTwinkle', allowedModes: ['idle', 'shortBreak'],
          cooldownSec: 16, weight: 1, clickable: true,
        },
        {
          id: 'starJar', name: '微光星愿瓶', x: 96, y: 17, width: 11, height: 11,
          standX: 72, facing: 1, poses: ['peekR', 'petHappy'], emote: 'star',
          lines: ['星愿瓶里的萤火微光亮起来啦✨'],
          durationSec: 2.5, propAnimKind: 'jarGlow', allowedModes: ['idle', 'shortBreak'],
          cooldownSec: 16, weight: 1, clickable: true,
        },
      ]),
      palette: Object.freeze({
        focus: Object.freeze({
          outline: '#262E45', skyTop: '#2B3654', skyMid: '#37466B', skyLow: '#485A85',
          moon: '#FFF3B8', starBright: '#FFF8D6', starDim: '#9CB2DC',
          wire: '#6B799E', bulb: '#F6C453', bulbCore: '#FFFDF0', bulbGlow: '#6C6660',
          rail: '#8B6249', railHi: '#B08265', railDark: '#5D3E2D',
          deck: '#7D5842', deckHi: '#9C7158', deckFront: '#5D3E2D',
          jar: '#93B8D8', jarGlow: '#FFE68A',
        }),
        shortBreak: Object.freeze({
          outline: '#22353E', skyTop: '#243C4A', skyMid: '#315262', skyLow: '#436B7A',
          moon: '#EBFCE0', starBright: '#D7FBE8', starDim: '#8CC4BC',
          wire: '#5E848C', bulb: '#74DDA8', bulbCore: '#F2FFF8', bulbGlow: '#436B6E',
          rail: '#786250', railHi: '#9B826D', railDark: '#524034',
          deck: '#6B5849', deckHi: '#8A7360', deckFront: '#4F3F34',
          jar: '#8BC9C4', jarGlow: '#A8F5CF',
        }),
        longBreak: Object.freeze({
          outline: '#282640', skyTop: '#2C2A4D', skyMid: '#3B3966', skyLow: '#4E4B80',
          moon: '#FCEBC4', starBright: '#F6E8FF', starDim: '#A89ED4',
          wire: '#736DA1', bulb: '#E8B878', bulbCore: '#FFF9EC', bulbGlow: '#5F5576',
          rail: '#7E5E58', railHi: '#A07C75', railDark: '#553D39',
          deck: '#6E534E', deckHi: '#8D6D67', deckFront: '#4E3936',
          jar: '#A8A4D8', jarGlow: '#FCE2AE',
        }),
      }),
      drawBackdrop(ctx, state) {
        const p = this.palette[state.mode] || this.palette.focus;
        fillSteppedShell(ctx, this.hitRects, p.skyTop, p.outline);
        px(ctx, 13, 8, 90, 7, p.skyMid);
        px(ctx, 6, 15, 104, 13, p.skyLow);
        // 左上像素弯月
        px(ctx, 27, 4, 4, 5, p.moon);
        px(ctx, 29, 5, 2, 3, p.skyTop);
        // 闪烁星群（moonRail 互动时齐闪 + 流星）
        const starP = animPhase(state, 'moonRail');
        const tw = state.reducedMotion ? 0 : Math.floor(state.time * 2.2) % 2;
        const stars = [
          [42, 4], [54, 6], [66, 4], [78, 7], [88, 5],
          [50, 12], [62, 11], [74, 13], [34, 13],
        ];
        for (let i = 0; i < stars.length; i++) {
          const lit = starP >= 0 ? true : (i + tw) % 2 === 0;
          px(ctx, stars[i][0], stars[i][1], 1, 1, lit ? p.starBright : p.starDim);
        }
        if (starP >= 0) {
          const mx = 48 + starP * 8;
          px(ctx, mx, 8, 4, 1, p.starBright);
          px(ctx, mx + 3, 9, 2, 1, p.moon);
        }
        // 串灯
        px(ctx, 15, 9, 86, 1, p.wire);
        for (let bx = 22; bx <= 94; bx += 12) {
          px(ctx, bx, 10, 2, 2, p.bulb);
          px(ctx, bx, 10, 1, 1, p.bulbCore);
        }
        // 露台护栏
        px(ctx, 6, 20, 104, 2, p.railHi);
        px(ctx, 6, 21, 104, 1, p.rail);
        for (let rx = 10; rx <= 104; rx += 8) px(ctx, rx, 22, 2, 6, p.rail);
        // 物件 1：左侧暖黄小挂灯 (x=8..17, y=12..26)
        const lanP = animPhase(state, 'warmLantern');
        const lsw = lanP === 1 ? 1 : 0;
        px(ctx, 12, 12, 1, 3, p.wire);
        px(ctx, 10 + lsw, 15, 5, 6, p.railDark);
        px(ctx, 11 + lsw, 16, 3, 4, lanP >= 0 ? p.bulbCore : p.bulb);
        // 物件 3：右侧星愿瓶 (x=96..106, y=17..27)
        const jarP = animPhase(state, 'starJar');
        px(ctx, 99, 20, 5, 1, p.railHi);
        px(ctx, 98, 21, 7, 7, p.jar);
        px(ctx, 99, 22, 5, 5, jarP >= 0 ? p.jarGlow : p.skyMid);
        px(ctx, 100, 24 - (jarP === 1 ? 1 : 0), 2, 2, p.bulbCore);
        if (jarP >= 0) px(ctx, 101, 18, 2, 1, p.starBright);
        // 露台雪松木地板
        px(ctx, 3, 28, 110, 4, p.deck);
        px(ctx, 3, 28, 110, 1, p.deckHi);
        for (let dx = 20; dx <= 96; dx += 18) px(ctx, dx, 29, 1, 3, p.deckFront);
      },
      drawForeground(ctx, state) {
        const p = this.palette[state.mode] || this.palette.focus;
        px(ctx, 3, 32, 110, 2, p.deckFront);
        px(ctx, 6, 25, 3, 7, p.railDark);
        px(ctx, 6, 25, 2, 1, p.railHi);
        px(ctx, 107, 25, 3, 7, p.railDark);
        px(ctx, 107, 25, 2, 1, p.railHi);
      },
    }),

    /* 4. 抹茶竹林小院（116×36；顶部中央 x=36..77 为超宽透明镂空穿透区） */
    bambooGarden: Object.freeze({
      id: 'bambooGarden',
      name: '抹茶竹林小院',
      subtitle: '镂空双竹冠 · 茶壶/石灯青石院',
      kind: 'scene',
      tags: Object.freeze(['nature', 'zen']),
      unlockSource: 'builtin',
      priceCoins: 0,
      unlockLabel: '',
      defaultUnlocked: true,
      canvasSize: Object.freeze({ width: CANVAS_WIDTH, height: CANVAS_HEIGHT }),
      footRow: FOOT_ROW,
      walkBounds: Object.freeze({ minX: 4, maxX: 88, footRow: FOOT_ROW }),
      hitPadding: 1,
      hitRects: BAMBOO_RECTS,
      reducedMotionSafe: true,
      props: freezeProps([
        {
          id: 'bambooGrove', name: '摇曳翠竹丛', x: 9, y: 11, width: 14, height: 17,
          standX: 23, facing: -1, poses: ['peekL', 'petHappy'], emote: 'note',
          lines: ['蹭了蹭青翠竹竿，飘下几片清香竹叶~'],
          durationSec: 2.6, propAnimKind: 'bambooRustle', allowedModes: ['idle', 'shortBreak'],
          cooldownSec: 16, weight: 1, clickable: true,
        },
        {
          id: 'teaPot', name: '石阶小茶壶', x: 78, y: 20, width: 10, height: 8,
          standX: 54, facing: 1, poses: ['sit', 'petHappy'], emote: 'heart',
          lines: ['抹茶小茶壶冒着袅袅热气，好惬意~'],
          durationSec: 2.5, propAnimKind: 'steamRise', allowedModes: ['idle', 'shortBreak'],
          cooldownSec: 16, weight: 1, clickable: true,
        },
        {
          id: 'stoneLantern', name: '庭院小石灯', x: 95, y: 13, width: 12, height: 15,
          standX: 71, facing: 1, poses: ['peekR', 'petHappy'], emote: 'star',
          lines: ['小石灯笼里的暖烛轻摇，照亮青石阶~'],
          durationSec: 2.6, propAnimKind: 'lanternSway', allowedModes: ['idle', 'shortBreak'],
          cooldownSec: 16, weight: 1, clickable: true,
        },
      ]),
      palette: Object.freeze({
        focus: Object.freeze({
          outline: '#3B4D3E', mistTop: '#EEF7EB', mistLow: '#DCEFD9',
          bamboo: '#63A86E', bambooHi: '#93D290', bambooDark: '#437C4E',
          stoneTop: '#D4DDD6', stoneFront: '#B3C0B8', stoneDark: '#8B9A91',
          lantern: '#AEB8B1', lanternHi: '#D3DDD6', candle: '#F6C453', candleCore: '#FFF7CE',
          pot: '#6B997C', potHi: '#98C4A6', steam: '#FFFFFF',
          moss: '#6EB069', mossHi: '#9AD68F',
        }),
        shortBreak: Object.freeze({
          outline: '#344F47', mistTop: '#E8FAF4', mistLow: '#D0F0E6',
          bamboo: '#4CA37C', bambooHi: '#7CD4AA', bambooDark: '#35785B',
          stoneTop: '#D1E0DC', stoneFront: '#AFC5BF', stoneDark: '#849E97',
          lantern: '#A8BDB8', lanternHi: '#CEE0DC', candle: '#F6D365', candleCore: '#FFFCE0',
          pot: '#5B9A8C', potHi: '#8CC8BA', steam: '#FFFFFF',
          moss: '#54AD82', mossHi: '#88DBAE',
        }),
        longBreak: Object.freeze({
          outline: '#364454', mistTop: '#E6EFF8', mistLow: '#D0DFEF',
          bamboo: '#5B8B8C', bambooHi: '#84B5B5', bambooDark: '#406669',
          stoneTop: '#CED8E3', stoneFront: '#ABB9C9', stoneDark: '#8494A8',
          lantern: '#A7B4C4', lanternHi: '#CBD6E3', candle: '#F2C06B', candleCore: '#FFF4D2',
          pot: '#64859E', potHi: '#8FB0C9', steam: '#F5F9FF',
          moss: '#639689', mossHi: '#8EC0B2',
        }),
      }),
      drawBackdrop(ctx, state) {
        const p = this.palette[state.mode] || this.palette.focus;
        fillSteppedShell(ctx, this.hitRects, p.mistTop, p.outline);
        px(ctx, 6, 19, 104, 9, p.mistLow);
        const bP = animPhase(state, 'bambooGrove');
        const sw = bP === 1 ? 1 : state.reducedMotion ? 0 : Math.floor(state.time * 1.3) % 2;
        // 左侧翠竹丛 (R0 + R2)
        px(ctx, 12, 4, 2, 24, p.bamboo);
        px(ctx, 12, 11, 2, 1, p.bambooDark);
        px(ctx, 12, 19, 2, 1, p.bambooDark);
        px(ctx, 18, 6, 2, 22, p.bambooDark);
        px(ctx, 18, 15, 2, 1, p.bambooHi);
        px(ctx, 10 + sw, 4, 8, 2, p.bambooHi);
        px(ctx, 16 + sw, 6, 10, 2, p.bamboo);
        px(ctx, 22 - sw, 8, 8, 2, p.bambooHi);
        if (bP >= 0) {
          px(ctx, 22, 14 + bP * 4, 2, 1, p.bambooHi);
          px(ctx, 15, 16 + (1 - bP) * 3, 2, 1, p.bambooHi);
        }
        // 右侧竹冠 (R1 + R2)
        px(ctx, 88, 5, 2, 23, p.bamboo);
        px(ctx, 88, 13, 2, 1, p.bambooDark);
        px(ctx, 82 + sw, 5, 10, 2, p.bambooHi);
        px(ctx, 90 - sw, 7, 10, 2, p.bamboo);
        // 物件 2：石阶小茶壶 (x=78..87, y=20..27)
        const tP = animPhase(state, 'teaPot');
        px(ctx, 80, 23, 6, 5, p.pot);
        px(ctx, 81, 22, 4, 1, p.potHi);
        px(ctx, 79, 24, 1, 2, p.pot);
        px(ctx, 86, 24, 2, 3, p.pot);
        if (tP >= 0) {
          px(ctx, 79 + tP, 20, 1, 2, p.steam);
          px(ctx, 82 - tP, 20, 1, 2, p.steam);
        }
        // 物件 3：庭院小石灯 (x=95..106, y=13..27)
        const slP = animPhase(state, 'stoneLantern');
        px(ctx, 97, 16, 8, 2, p.lanternHi);
        px(ctx, 99, 15, 4, 1, p.outline);
        px(ctx, 98, 18, 6, 4, p.lantern);
        px(ctx, 100, 19, 2, 2, slP === 1 ? p.candleCore : p.candle);
        px(ctx, 100, 22, 2, 5, p.lantern);
        px(ctx, 97, 26, 8, 2, p.stoneDark);
        // 青石台面
        px(ctx, 3, 28, 110, 4, p.stoneTop);
        px(ctx, 32, 29, 1, 3, p.stoneFront);
        px(ctx, 64, 29, 1, 3, p.stoneFront);
      },
      drawForeground(ctx, state) {
        const p = this.palette[state.mode] || this.palette.focus;
        px(ctx, 3, 32, 110, 1, p.stoneFront);
        px(ctx, 4, 33, 108, 1, p.stoneDark);
        px(ctx, 9, 34, 98, 1, p.moss);
        px(ctx, 6, 29, 3, 2, p.mossHi);
        px(ctx, 105, 29, 3, 2, p.mossHi);
      },
    }),

    /* 5. 纯净无背景（动态收紧 walkBounds 28..64，仅宠物居中活动/命中区） */
    none: Object.freeze({
      id: 'none',
      name: '纯净无背景',
      subtitle: '仅小宠本体 · 极致通透',
      kind: 'none',
      tags: Object.freeze(['minimal', 'transparent']),
      unlockSource: 'builtin',
      priceCoins: 0,
      unlockLabel: '',
      defaultUnlocked: true,
      canvasSize: Object.freeze({ width: CANVAS_WIDTH, height: CANVAS_HEIGHT }),
      footRow: FOOT_ROW,
      walkBounds: Object.freeze({ minX: 28, maxX: 64, footRow: FOOT_ROW }),
      hitPadding: 0,
      hitRects: Object.freeze([]),
      props: Object.freeze([]),
      reducedMotionSafe: true,
      palette: Object.freeze({
        focus: Object.freeze({}),
        shortBreak: Object.freeze({}),
        longBreak: Object.freeze({}),
      }),
      drawBackdrop: null,
      drawForeground: null,
    }),

    /* 6. 晴雨观景台（商店 120 金币永久解锁 · 动态昼夜与天气平滑渐变，116×36） */
    skyHorizon: Object.freeze({
      id: 'skyHorizon',
      name: '晴雨观景台',
      subtitle: '实时昼夜流转 · 风铃/气象灯/雨露盆栽',
      kind: 'scene',
      dynamic: true,
      tags: Object.freeze(['weather', 'day-night', 'premium']),
      unlockSource: 'shop',
      priceCoins: 120,
      unlockLabel: '商店 · 120 金币',
      defaultUnlocked: false,
      canvasSize: Object.freeze({ width: CANVAS_WIDTH, height: CANVAS_HEIGHT }),
      footRow: FOOT_ROW,
      walkBounds: Object.freeze({ minX: 4, maxX: 88, footRow: FOOT_ROW }),
      hitPadding: 1,
      hitRects: SKY_HORIZON_RECTS,
      reducedMotionSafe: true,
      props: freezeProps([
        SKY_HORIZON_PROPS[0],
        SKY_HORIZON_PROPS[1],
        SKY_HORIZON_PROPS[2],
      ]),
      palette: SKY_HORIZON_PALETTE,
      drawBackdrop(ctx, state) {
        const Weather = getWeatherEngine();
        if (!Weather || typeof Weather.drawSkyHorizonBackdrop !== 'function') return;
        Weather.drawSkyHorizonBackdrop(ctx, state);
      },
      drawForeground(ctx, state) {
        const Weather = getWeatherEngine();
        if (!Weather || typeof Weather.drawSkyHorizonForeground !== 'function') return;
        Weather.drawSkyHorizonForeground(ctx, state);
      },
    }),
  });

  function normalizeBackgroundId(id) {
    if (typeof id === 'string' && Object.prototype.hasOwnProperty.call(PET_BACKGROUNDS, id)) return id;
    return DEFAULT_BACKGROUND_ID;
  }

  function getBackground(id) {
    return PET_BACKGROUNDS[normalizeBackgroundId(id)];
  }

  function getProps(id) {
    const bg = getBackground(id);
    return bg && Array.isArray(bg.props) ? bg.props : Object.freeze([]);
  }

  function listBackgrounds(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const unlockedOnly = opts.unlockedOnly === true;
    const unlockedIds = Array.isArray(opts.unlockedIds) ? opts.unlockedIds : null;
    return BACKGROUND_ORDER.map(function (id) {
      const bg = PET_BACKGROUNDS[id];
      const unlocked = unlockedIds
        ? unlockedIds.indexOf(id) !== -1 || bg.defaultUnlocked === true
        : bg.defaultUnlocked === true;
      return {
        id: bg.id,
        name: bg.name,
        subtitle: bg.subtitle,
        kind: bg.kind,
        tags: bg.tags.slice(),
        unlockSource: bg.unlockSource,
        priceCoins: bg.priceCoins,
        unlockLabel: bg.unlockLabel,
        defaultUnlocked: bg.defaultUnlocked === true,
        unlocked: unlocked,
        propCount: bg.props.length,
        hitCount: bg.hitRects.length,
      };
    }).filter(function (entry) {
      return !unlockedOnly || entry.unlocked;
    });
  }

  function getBackgroundHitRects(id, canvasRect) {
    const bg = getBackground(id);
    if (!bg || bg.kind === 'none' || !bg.hitRects.length || !canvasRect) return [];
    let rect = canvasRect;
    if (
      typeof rect.getBoundingClientRect === 'function' &&
      !(typeof rect.left === 'number' && typeof rect.width === 'number')
    ) {
      rect = rect.getBoundingClientRect();
    }
    if (
      !rect ||
      typeof rect.left !== 'number' ||
      typeof rect.top !== 'number' ||
      typeof rect.width !== 'number' ||
      typeof rect.height !== 'number' ||
      rect.width <= 0 ||
      rect.height <= 0
    ) {
      return [];
    }
    const cw = rect.width / CANVAS_WIDTH;
    const ch = rect.height / CANVAS_HEIGHT;
    const pad = bg.hitPadding || 0;
    return bg.hitRects.map(function (r, idx) {
      return {
        id: 'background:' + idx,
        role: 'background',
        x: rect.left + r.x * cw - pad,
        y: rect.top + r.y * ch - pad,
        w: r.w * cw + pad * 2,
        h: r.h * ch + pad * 2,
      };
    });
  }

  /* 支持两种调用：drawBackgroundLayer(ctx, id, 'backdrop'|'foreground', state)
   * 以及兼容简写：drawBackgroundLayer(ctx, id, state)（默认 backdrop；state.layer 可覆盖） */
  function drawBackgroundLayer(ctx, id, layer, state) {
    if (!ctx || typeof ctx.fillRect !== 'function') return false;
    let actualLayer = layer;
    let actualState = state;
    if (typeof layer !== 'string') {
      actualState = layer;
      actualLayer = actualState && typeof actualState.layer === 'string' ? actualState.layer : 'backdrop';
    }
    const bg = getBackground(id);
    if (!bg || bg.kind === 'none') return false;
    const fn = actualLayer === 'foreground' ? bg.drawForeground : bg.drawBackdrop;
    if (typeof fn !== 'function') return false;
    const raw = actualState && typeof actualState === 'object' ? actualState : {};
    const drawState = Object.assign(
      { mode: 'focus', reducedMotion: false, time: 0, propAnim: null },
      raw
    );
    fn.call(bg, ctx, drawState);
    return true;
  }

  function validateBackground(def) {
    const errors = [];
    if (!def || typeof def !== 'object') {
      return { ok: false, errors: ['background definition must be an object'] };
    }
    const id = typeof def.id === 'string' ? def.id : '(unknown)';
    if (typeof def.id !== 'string' || !ID_PATTERN.test(def.id)) errors.push(id + ': invalid id');
    if (typeof def.name !== 'string' || !def.name.trim()) errors.push(id + ': missing name');
    if (typeof def.subtitle !== 'string') errors.push(id + ': missing subtitle');
    if (def.kind !== 'scene' && def.kind !== 'none') errors.push(id + ': invalid kind');
    if (!Array.isArray(def.tags) || def.tags.some(function (t) { return typeof t !== 'string' || !t.trim(); })) {
      errors.push(id + ': invalid tags');
    }
    if (typeof def.unlockSource !== 'string' || !def.unlockSource) errors.push(id + ': missing unlockSource');
    if (typeof def.priceCoins !== 'number' || !isFinite(def.priceCoins) || def.priceCoins < 0) {
      errors.push(id + ': invalid priceCoins');
    }
    if (typeof def.unlockLabel !== 'string') errors.push(id + ': missing unlockLabel');
    if (typeof def.defaultUnlocked !== 'boolean') errors.push(id + ': missing defaultUnlocked');
    if (
      !def.canvasSize ||
      def.canvasSize.width !== CANVAS_WIDTH ||
      def.canvasSize.height !== CANVAS_HEIGHT
    ) {
      errors.push(id + ': canvasSize must be 116x36');
    }
    if (def.footRow !== FOOT_ROW) errors.push(id + ': footRow must be 28');
    if (
      !def.walkBounds ||
      typeof def.walkBounds !== 'object' ||
      !Number.isFinite(def.walkBounds.minX) ||
      !Number.isFinite(def.walkBounds.maxX) ||
      def.walkBounds.footRow !== FOOT_ROW ||
      def.walkBounds.minX < 0 ||
      def.walkBounds.maxX > CANVAS_WIDTH - 24 ||
      def.walkBounds.maxX <= def.walkBounds.minX
    ) {
      errors.push(id + ': invalid walkBounds');
    }
    if (!(def.hitPadding >= 0 && def.hitPadding <= 2)) errors.push(id + ': hitPadding must be 0..2');
    if (!Array.isArray(def.hitRects)) {
      errors.push(id + ': hitRects must be an array');
    } else {
      if (def.kind === 'scene' && (def.hitRects.length < 3 || def.hitRects.length > 6)) {
        errors.push(id + ': scene needs 3..6 stepped hitRects');
      }
      if (def.kind === 'none' && def.hitRects.length !== 0) {
        errors.push(id + ': none must have empty hitRects');
      }
      def.hitRects.forEach(function (r, idx) {
        if (
          !r ||
          !Number.isInteger(r.x) ||
          !Number.isInteger(r.y) ||
          !Number.isInteger(r.w) ||
          !Number.isInteger(r.h) ||
          r.w <= 0 ||
          r.h <= 0 ||
          r.x < 0 ||
          r.y < 0 ||
          r.x + r.w > CANVAS_WIDTH ||
          r.y + r.h > CANVAS_HEIGHT
        ) {
          errors.push(id + ' hitRect[' + idx + '] out of bounds or non-integer');
        }
      });
    }
    if (!Array.isArray(def.props)) {
      errors.push(id + ': props must be an array');
    } else {
      if (def.kind === 'none' && def.props.length !== 0) errors.push(id + ': none must have empty props');
      const seenPropIds = {};
      def.props.forEach(function (prop) {
        if (!prop || typeof prop !== 'object') {
          errors.push(id + ': invalid prop');
          return;
        }
        const pfx = id + '.' + (typeof prop.id === 'string' ? prop.id : '(unknown)');
        if (typeof prop.id !== 'string' || !ID_PATTERN.test(prop.id)) errors.push(pfx + ': invalid id');
        if (seenPropIds[prop.id]) errors.push(pfx + ': duplicate prop id');
        seenPropIds[prop.id] = true;
        if (typeof prop.name !== 'string' || !prop.name.trim()) errors.push(pfx + ': missing name');
        if (
          !Number.isInteger(prop.x) || !Number.isInteger(prop.y) ||
          !Number.isInteger(prop.width) || !Number.isInteger(prop.height) ||
          prop.width <= 0 || prop.height <= 0 ||
          prop.x < 0 || prop.y < 0 ||
          prop.x + prop.width > CANVAS_WIDTH || prop.y + prop.height > CANVAS_HEIGHT
        ) {
          errors.push(pfx + ': invalid rect');
        } else if (def.kind === 'scene' && !rectCoveredByRects(prop.x, prop.y, prop.width, prop.height, def.hitRects)) {
          errors.push(pfx + ': click rect outside hitRects');
        }
        const wb = def.walkBounds || { minX: 0, maxX: 0 };
        if (!Number.isFinite(prop.standX) || prop.standX < wb.minX || prop.standX > wb.maxX) {
          errors.push(pfx + ': standX outside walkBounds');
        }
        if (prop.facing !== 1 && prop.facing !== -1) errors.push(pfx + ': facing must be 1 or -1');
        if (!Array.isArray(prop.poses) || prop.poses.length === 0 ||
            prop.poses.some(function (pose) { return typeof pose !== 'string' || !pose.trim(); })) {
          errors.push(pfx + ': invalid poses');
        }
        if (typeof prop.emote !== 'string' || !prop.emote.trim()) errors.push(pfx + ': missing emote');
        if (!Array.isArray(prop.lines) || prop.lines.length === 0 ||
            prop.lines.some(function (line) { return typeof line !== 'string' || !line.trim(); })) {
          errors.push(pfx + ': invalid lines');
        }
        if (!Number.isFinite(prop.durationSec) || prop.durationSec <= 0 || prop.durationSec > 10) {
          errors.push(pfx + ': invalid durationSec');
        }
        if (PROP_ANIM_KINDS.indexOf(prop.propAnimKind) === -1) errors.push(pfx + ': invalid propAnimKind');
        if (!Array.isArray(prop.allowedModes) || prop.allowedModes.length === 0 ||
            prop.allowedModes.some(function (mode) {
              return mode !== 'idle' && mode !== 'shortBreak';
            })) {
          errors.push(pfx + ': allowedModes must be idle/shortBreak only');
        }
        if (prop.allowedModes && (prop.allowedModes.indexOf('focus') !== -1 || prop.allowedModes.indexOf('longBreak') !== -1)) {
          errors.push(pfx + ': focus/longBreak must not be allowed');
        }
        if (prop.cooldownSec !== undefined &&
            (!Number.isFinite(prop.cooldownSec) || prop.cooldownSec < 0)) {
          errors.push(pfx + ': invalid cooldownSec');
        }
        if (prop.weight !== undefined && (!Number.isFinite(prop.weight) || prop.weight <= 0)) {
          errors.push(pfx + ': invalid weight');
        }
        if (prop.clickable !== undefined && typeof prop.clickable !== 'boolean') {
          errors.push(pfx + ': invalid clickable');
        }
      });
    }
    if (!def.palette || typeof def.palette !== 'object') {
      errors.push(id + ': missing palette');
    } else {
      MODES.forEach(function (mode) {
        const pal = def.palette[mode];
        if (!pal || typeof pal !== 'object') {
          errors.push(id + ': missing palette.' + mode);
          return;
        }
        const keys = Object.keys(pal);
        if (def.kind === 'scene' && keys.length === 0) errors.push(id + ': empty palette.' + mode);
        keys.forEach(function (key) {
          const value = pal[key];
          if (typeof value !== 'string' || !HEX_PATTERN.test(value) || value.toUpperCase() === '#000000') {
            errors.push(id + '.' + mode + '.' + key + ' invalid color ' + value);
          }
        });
      });
    }
    if (def.kind === 'scene') {
      if (typeof def.drawBackdrop !== 'function') errors.push(id + ': missing drawBackdrop');
      if (def.drawForeground !== null && typeof def.drawForeground !== 'function') {
        errors.push(id + ': drawForeground must be function or null');
      }
    } else {
      if (def.drawBackdrop !== null || def.drawForeground !== null) {
        errors.push(id + ': none must not draw');
      }
    }
    if (def.reducedMotionSafe !== true) errors.push(id + ': reducedMotionSafe must be true');
    return { ok: errors.length === 0, errors: errors };
  }

  function validateRegistry() {
    const errors = [];
    const seen = {};
    BACKGROUND_ORDER.forEach(function (id) {
      if (seen[id]) errors.push('duplicate background id in order: ' + id);
      seen[id] = true;
      const bg = PET_BACKGROUNDS[id];
      if (!bg) {
        errors.push('missing background: ' + id);
        return;
      }
      if (bg.id !== id) errors.push('id mismatch: ' + id + ' != ' + bg.id);
      const result = validateBackground(bg);
      if (!result.ok) errors.push.apply(errors, result.errors);
    });
    Object.keys(PET_BACKGROUNDS).forEach(function (id) {
      if (BACKGROUND_ORDER.indexOf(id) === -1) errors.push('background not in BACKGROUND_ORDER: ' + id);
    });
    return { ok: errors.length === 0, errors: errors };
  }

  return Object.freeze({
    SCHEMA_VERSION: SCHEMA_VERSION,
    CANVAS_WIDTH: CANVAS_WIDTH,
    CANVAS_HEIGHT: CANVAS_HEIGHT,
    FOOT_ROW: FOOT_ROW,
    DEFAULT_FOOT_ROW: DEFAULT_FOOT_ROW,
    STAGE_OFFSET_X: STAGE_OFFSET_X,
    STAGE_OFFSET_Y: STAGE_OFFSET_Y,
    DEFAULT_BACKGROUND_ID: DEFAULT_BACKGROUND_ID,
    BACKGROUND_ORDER: BACKGROUND_ORDER,
    PROP_ANIM_KINDS: PROP_ANIM_KINDS,
    ALLOWED_PROP_MODES: ALLOWED_PROP_MODES,
    PET_BACKGROUNDS: PET_BACKGROUNDS,
    normalizeBackgroundId: normalizeBackgroundId,
    getBackground: getBackground,
    getProps: getProps,
    listBackgrounds: listBackgrounds,
    getBackgroundHitRects: getBackgroundHitRects,
    drawBackgroundLayer: drawBackgroundLayer,
    validateBackground: validateBackground,
    validateRegistry: validateRegistry,
  });
});
