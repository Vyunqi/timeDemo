(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroPetPixels = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SPRITE_SIZE = 24;
  const MINI_SIZE = 18;
  const TREAT_WIDTH = 10;
  const TREAT_HEIGHT = 8;
  const STAGE_LOGICAL_HEIGHT = 36;
  const DESK_TOP_Y = 28;
  const PET_GROUND_Y = 7; // 7 + 21 = 28, feet planted cleanly on desk top

  const SPECIES_IDS = Object.freeze(['cat', 'dog', 'redPanda', 'penguin']);
  const POSES = Object.freeze([
    'stand',
    'walk1',
    'walk2',
    'sit',
    'sitBlink',
    'focus1',
    'focus2',
    'sleep1',
    'sleep2',
    'petSquish',
    'petHappy',
    'eat1',
    'eat2',
    'celebrate1',
    'celebrate2',
  ]);

  const WALK_CYCLE = Object.freeze(['walk1', 'stand', 'walk2', 'stand']);

  /* 11 个扩展姿势（与既有 15 个核心姿势隔离，旧 FRAMES 60 帧逐像素不变） */
  const EXTRA_POSES = Object.freeze([
    'stretch1',
    'stretch2',
    'yawn',
    'peekL',
    'peekR',
    'focusBlink',
    'heartPose',
    'sig1',
    'sig2',
    'parade1',
    'parade2',
  ]);

  /* V2 12 个新姿势（独立于 POSES / EXTRA_POSES，4 物种共 48 帧） */
  const V2_POSES = Object.freeze([
    'groom1',
    'groom2',
    'wag1',
    'wag2',
    'pounce1',
    'pounce2',
    'purr1',
    'purr2',
    'nuzzle1',
    'nuzzle2',
    'dangle1',
    'dangle2',
  ]);

  const V2_POSE_LABELS = Object.freeze({
    groom1: '理毛·抬爪',
    groom2: '理毛·搓脸',
    wag1: '欢摆·左晃',
    wag2: '欢摆·右晃',
    pounce1: '扑跃·蓄力',
    pounce2: '扑跃·腾空',
    purr1: '撸毛·呼噜1',
    purr2: '撸毛·呼噜2',
    nuzzle1: '贴贴·左蹭',
    nuzzle2: '贴贴·右蹭',
    dangle1: '拎起·晃腿1',
    dangle2: '拎起·晃腿2',
  });

  const FRAME_CACHE_LIMIT = 512;

  const TREAT_BY_SPECIES = Object.freeze({
    cat: 'driedFish',
    dog: 'boneBiscuit',
    redPanda: 'bambooShoot',
    penguin: 'silverFish',
  });

  const PALETTES = Object.freeze({
    cat: Object.freeze({
      k: '#5A392B', // warm cocoa outline
      f: '#F5CB9E', // creamy apricot fur
      l: '#FCE4C6', // highlight fur
      s: '#DC9559', // tabby stripes / shade
      b: '#FFF8F0', // cream belly & tail tip
      p: '#F4A3A3', // blush & inner ear
      e: '#3A231B', // dark espresso eye
      h: '#FFFFFF', // crisp eye highlight
      m: '#E48989', // pink nose
      o: '#C97B42', // accent shade
      q: '#D94E3B', // prop accent
      c: '#D94E3B', // collar red
      g: '#F6C453', // gold bell / crown / sparkle
      r: '#FFF3B8', // gold highlight
    }),
    dog: Object.freeze({
      k: '#543527',
      f: '#E7AD6E', // warm caramel shiba fur
      l: '#F6D19E', // soft ear inner & tail shine
      s: '#C68245',
      b: '#FFF9F2', // shiba urajiro cheeks, eyebrows & belly
      p: '#F4A09B',
      e: '#38231A',
      h: '#FFFFFF',
      m: '#4A2D20', // shiba dark button nose
      o: '#B47138',
      q: '#D94E3B',
      c: '#D94E3B',
      g: '#F6C453',
      r: '#FFF3B8',
    }),
    redPanda: Object.freeze({
      k: '#4D2F24',
      f: '#CE6A44', // warm russet chestnut fur
      l: '#E9A579', // amber tail stripe
      s: '#533227', // dark cocoa paws
      b: '#FFF7EE', // white ear rim, cheek mask & eyebrows
      p: '#F29A94',
      e: '#321D16',
      h: '#FFFFFF',
      m: '#4D2F24',
      o: '#A84E2D',
      q: '#D94E3B',
      c: '#D94E3B',
      g: '#F6C453',
      r: '#FFF3B8',
    }),
    penguin: Object.freeze({
      k: '#384656', // soft warm slate outline
      f: '#6B86A0', // misty blue plumage
      l: '#92ADC6', // powder-blue crown shine
      s: '#516B84', // flipper shadow
      b: '#FCFDFE', // snowy white face & belly
      p: '#F5A5AA',
      e: '#25313E',
      h: '#FFFFFF',
      m: '#F4BC54', // sunny butter-yellow beak & feet
      o: '#DE9B35', // beak lower shade
      q: '#E36452', // cozy coral focus headphones
      c: '#D94E3B',
      g: '#F6C453',
      r: '#FFF3B8',
    }),
  });

  /* 4 Exclusive Pixel Treats (10x8) */
  const TREATS = Object.freeze({
    driedFish: Object.freeze({
      crumbColor: '#F2B863',
      palette: Object.freeze({ k: '#5A392B', a: '#F2B863', b: '#FCE0A8', c: '#D68D38' }),
      grid: Object.freeze([
        '..........',
        '..kkkkk..k',
        '.kabbbakkk',
        'kabkabbakk',
        'kacccccakk',
        '.kaaaaakkk',
        '..kkkkk..k',
        '..........',
      ]),
    }),
    boneBiscuit: Object.freeze({
      crumbColor: '#F6DFB7',
      palette: Object.freeze({ k: '#543527', a: '#F6DFB7', b: '#FFF4DC', c: '#DDB982' }),
      grid: Object.freeze([
        '.kk....kk.',
        'kbbk..kbbk',
        'kbaakkkbak',
        '.kbaaaabk.',
        '.kcaaaack.',
        'kcaakkkcak',
        'kcck..kcck',
        '.kk....kk.',
      ]),
    }),
    bambooShoot: Object.freeze({
      crumbColor: '#96CF73',
      palette: Object.freeze({ k: '#4D2F24', a: '#96CF73', b: '#C7EBA6', c: '#629C47', d: '#E8D9B5' }),
      grid: Object.freeze([
        '....kk....',
        '...kbbk...',
        '...kabk...',
        '..kaccak..',
        '..kaabak..',
        '.kaccccak.',
        '.kddddddk.',
        '..kkkkkk..',
      ]),
    }),
    silverFish: Object.freeze({
      crumbColor: '#A9C8E2',
      palette: Object.freeze({ k: '#384656', a: '#A9C8E2', b: '#E4F2FC', c: '#799EC0' }),
      grid: Object.freeze([
        '..........',
        '..kkkkk..k',
        '.kabbbakkk',
        'kabkabbakk',
        'kacccccakk',
        '.kaaaaakkk',
        '..kkkkk..k',
        '..........',
      ]),
    }),
  });

  /* 4 Special Treats (10x8, 商店专属，不改变既有 TREATS 4 键与物种映射) */
  const EXTRA_TREATS = Object.freeze({
    strawberryDaifuku: Object.freeze({
      id: 'strawberryDaifuku',
      name: '草莓奶油大福',
      shortName: '草莓大福',
      price: 15,
      affectionGain: 12,
      effect: 'doubleHeart',
      fxLabel: '双倍大爱心',
      desc: '软糯雪白大福配鲜红草莓，吃完飘出双倍粉红大爱心',
      crumbColor: '#F4A3A8',
      palette: Object.freeze({
        k: '#5A392B',
        r: '#E2585E',
        g: '#6CB374',
        w: '#FFFBF5',
        h: '#F9D3D8',
        s: '#F2ABB4',
      }),
      grid: Object.freeze([
        '...kkkk...',
        '..kgrrgk..',
        '.kwwrrwwk.',
        'kwwwwwwwwk',
        'kwwhwwhwwk',
        'kwhhhhhhwk',
        '.kssssssk.',
        '..kkkkkk..',
      ]),
      speeches: Object.freeze({
        cat: '软糯糯的草莓大福！沾了满嘴奶油也超幸福喵~',
        dog: '嗷呜一口吞掉草莓奶油大福，甜到尾巴摇成波浪啦！',
        redPanda: '双手捧着软乎乎的草莓大福啃啃啃，脸颊都变粉啦~',
        penguin: '咕咚！冰凉软甜的草莓大福，比小银鱼还让人心动！',
      }),
    }),
    honeyStarCookie: Object.freeze({
      id: 'honeyStarCookie',
      name: '蜂蜜星光饼干',
      shortName: '星光饼干',
      price: 30,
      affectionGain: 18,
      effect: 'signature',
      fxLabel: '触发招牌动作',
      desc: '香酥蜂蜜星星饼干，吃完立刻耍一次物种专属招牌动作！',
      crumbColor: '#F5C45A',
      magic: true,
      starBurstOnEat: true,
      palette: Object.freeze({
        k: '#5A392B',
        a: '#F5C45A',
        b: '#FFF0B8',
        c: '#D89236',
        h: '#FFFDF6',
      }),
      grid: Object.freeze([
        '....kk....',
        '...kbbk...',
        '.kkbaabkk.',
        'kbbaahabbk',
        '.kcaahack.',
        '..kaaaak..',
        '.kcckkcck.',
        '.kk....kk.',
      ]),
      speeches: Object.freeze({
        cat: '咔嚓！蜂蜜星光饼干能量满格——看我翻肚皮打滚卖萌喵！',
        dog: '好香的蜂蜜星星！开心到忍不住原地转圈圈汪！',
        redPanda: '嚼到星星糖霜啦！高举双爪给你看我的拿手绝活~',
        penguin: '星光蜂蜜充能完毕！咻——肚皮滑行向你致敬！',
      }),
    }),
    rainbowMacaron: Object.freeze({
      id: 'rainbowMacaron',
      name: '彩虹奇迹马卡龙',
      shortName: '彩虹马卡龙',
      price: 40,
      affectionGain: 22,
      effect: 'rainbowRain',
      fxLabel: '彩虹星心雨',
      desc: '三色渐变法式马卡龙，触发满屏彩虹像素星心雨与惊喜台词',
      crumbColor: '#F49BB8',
      magic: true,
      palette: Object.freeze({
        k: '#5A392B',
        p: '#F49BB8',
        l: '#FFD6E5',
        y: '#FFE68A',
        m: '#8CD5B8',
        s: '#92C5EC',
      }),
      grid: Object.freeze([
        '..kkkkkk..',
        '.kplllppk.',
        'kppppppppk',
        'kyymmmmyyk',
        'kyyyyyyyyk',
        'kssssssssk',
        '.kssmmssk.',
        '..kkkkkk..',
      ]),
      surpriseLines: Object.freeze([
        '哇！咬开彩虹马卡龙的瞬间，书桌上空下起了彩色星心雨！',
        '神秘口味揭晓——是蜂蜜柠檬撞见薄荷云朵的味道，好运 +100%！',
        '叮咚！吃到隐藏彩虹夹心，今天的每一轮专注都会顺顺利利！',
        '彩虹奇迹发动中✨ 连窗边的阳光都变成甜丝丝的马卡龙色啦！',
      ]),
    }),
    royalBento: Object.freeze({
      id: 'royalBento',
      name: '黄金豪华便当',
      shortName: '豪华便当',
      price: 50,
      affectionGain: 30,
      effect: 'goldenFeast',
      fxLabel: '金色星屑雨',
      desc: '漆红金边豪华饭团三文鱼便当，好感暴涨 + 金色星屑礼花',
      crumbColor: '#F6C453',
      magic: true,
      palette: Object.freeze({
        k: '#5A392B',
        b: '#C94B3B',
        g: '#F6C453',
        w: '#FFFBF3',
        o: '#F08C5B',
        v: '#6EB573',
      }),
      grid: Object.freeze([
        '.kkkkkkkk.',
        'kggggggggk',
        'kbwwwbggbk',
        'kbwkwbggbk',
        'kbwwwboobk',
        'kbvvvboobk',
        'kbbbbbbbbk',
        '.kkkkkkkk.',
      ]),
      speeches: Object.freeze({
        cat: '哇塞是金边豪华大餐！三文鱼玉子烧太奢侈了，我永远站你这边喵！',
        dog: '超级无敌黄金豪华便当！吃饱饱的我有十倍力气陪你冲刺汪！',
        redPanda: '眼睛都在冒金星啦！这么多好吃的，这是我收过最棒的犒劳~',
        penguin: '海苔饭团配鲜嫩三文鱼！拍着翅膀为最慷慨的拍档热烈鼓掌！',
      }),
    }),
  });

  /* 4 Affection Accessories Pixel Matrices (overlay using getPoseMetrics anchors) */
  const CROWN_GRID = Object.freeze([
    '.k.k.k.',
    'kgkgkgk',
    'kggcggk',
    '.kkkkk.',
  ]);

  /* 4 物种专属招牌彩蛋动作元数据（Lv.2 亲密起解锁，连续轻抚 3 次触发） */
  const SPECIES_SIGNATURE_META = Object.freeze({
    cat: Object.freeze({
      id: 'roll',
      name: '翻肚皮打滚',
      shortName: '翻肚皮踩奶',
      minLevelIndex: 2,
      poses: Object.freeze(['sig1', 'sig2']),
    }),
    dog: Object.freeze({
      id: 'spin',
      name: '兴奋转圈摇尾',
      shortName: '原地转圈',
      minLevelIndex: 2,
      poses: Object.freeze(['sig1', 'sig2']),
    }),
    redPanda: Object.freeze({
      id: 'standWave',
      name: '立起高举双爪',
      shortName: '高举双爪',
      minLevelIndex: 2,
      poses: Object.freeze(['sig1', 'sig2']),
    }),
    penguin: Object.freeze({
      id: 'bellySlide',
      name: '肚皮贴桌滑行',
      shortName: '肚皮滑行',
      minLevelIndex: 2,
      poses: Object.freeze(['sig1', 'sig2']),
    }),
  });

  /* 3-Mode Desk Strip Color Themes (synced with body[data-mode]) */
  const DESK_THEMES = Object.freeze({
    focus: Object.freeze({
      wall: '#FFF8F0',
      win: '#FFF0E0',
      mullion: '#F6DEC7',
      desk: '#E8C5A6',
      edge: '#D9AD8A',
      shine: '#F4DAC2',
      pot: '#C97A57',
      potRim: '#5A392B',
      leaf: '#6DB475',
      book1: '#D96B59',
      book2: '#F3C87B',
      page: '#FFFDF8',
      shadow: 'rgba(90, 57, 43, 0.16)',
      lampGlow: 'rgba(246, 196, 83, 0.24)',
    }),
    shortBreak: Object.freeze({
      wall: '#F3FAF6',
      win: '#E4F4EC',
      mullion: '#CFE8DC',
      desk: '#CFE4C6',
      edge: '#B3D1A8',
      shine: '#E1F0DA',
      pot: '#D08962',
      potRim: '#4E5B52',
      leaf: '#4E9E6E',
      book1: '#53A683',
      book2: '#F2CA7B',
      page: '#FFFDF8',
      shadow: 'rgba(38, 86, 64, 0.14)',
      lampGlow: 'rgba(130, 212, 168, 0.22)',
    }),
    longBreak: Object.freeze({
      wall: '#F2F6FC',
      win: '#E2ECFA',
      mullion: '#CEDDF2',
      desk: '#D4DEEC',
      edge: '#B8C8DF',
      shine: '#E5EDF7',
      pot: '#B98268',
      potRim: '#475569',
      leaf: '#619C84',
      book1: '#5E88C2',
      book2: '#E9C682',
      page: '#FFFDF8',
      shadow: 'rgba(42, 66, 102, 0.15)',
      lampGlow: 'rgba(138, 174, 230, 0.22)',
    }),
  });

  function getPoseMetrics(species, pose) {
    const isPenguin = species === 'penguin';
    let headY = isPenguin ? 6 : 5;
    let crownX = 9;
    let hideNeck = false;
    if (pose === 'walk2' || pose === 'sit' || pose === 'sitBlink') headY += 1;
    if (pose === 'petSquish') headY += 2;
    if (pose === 'focus1' || pose === 'focus2' || pose === 'focusBlink') {
      headY += isPenguin ? 1 : 2;
    }
    if (pose === 'yawn') headY += 1;
    if (pose === 'sleep1') {
      headY = isPenguin ? 10 : 9;
      hideNeck = true;
    }
    if (pose === 'sleep2') {
      headY = isPenguin ? 11 : 10;
      hideNeck = true;
    }
    if (pose === 'celebrate1' || pose === 'parade1') headY -= 2;
    if (pose === 'celebrate2' || pose === 'parade2') headY -= 1;
    if (pose === 'stretch1') {
      headY = isPenguin ? 6 : 9;
      if (!isPenguin) {
        crownX = 12;
        hideNeck = true;
      }
    }
    if (pose === 'stretch2') {
      headY = isPenguin ? 5 : 10;
      if (!isPenguin) {
        crownX = 12;
        hideNeck = true;
      }
    }
    if (pose === 'sig1' || pose === 'sig2') {
      if (species === 'cat') {
        headY = 10;
        crownX = 4;
        hideNeck = true;
      } else if (species === 'penguin') {
        headY = 10;
        crownX = 13;
        hideNeck = true;
      } else if (species === 'redPanda') {
        headY = 4;
        crownX = 8;
      } else if (species === 'dog') {
        headY = pose === 'sig1' ? 5 : 4;
        crownX = 9;
      }
    }

    const neckY = Math.min(
      22,
      isPenguin ? headY + 9 : pose === 'petSquish' ? headY + 9 : headY + 10
    );
    const crownY = Math.max(0, headY - 3);
    return Object.freeze({
      headY: headY,
      neckY: neckY,
      charmY: Math.min(23, neckY + 1),
      crownX: crownX,
      crownY: crownY,
      mouthX: 12,
      mouthY: Math.min(23, headY + 7),
      isSleep: hideNeck,
    });
  }

  function buildPetFrameGrid(species, pose) {
    const g = [];
    for (let r = 0; r < SPRITE_SIZE; r++) {
      g[r] = new Array(SPRITE_SIZE).fill('.');
    }
    function px(x, y, c) {
      const ix = Math.round(x);
      const iy = Math.round(y);
      if (ix >= 0 && ix < SPRITE_SIZE && iy >= 0 && iy < SPRITE_SIZE) {
        g[iy][ix] = c;
      }
    }
    function rect(x, y, w, h, c) {
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) px(x + i, y + j, c);
      }
    }

    const m = getPoseMetrics(species, pose);
    const headY = m.headY;
    const isSleep = m.isSleep;
    const isFocus = pose === 'focus1' || pose === 'focus2';
    const isSquish = pose === 'petSquish';
    const isHappy = pose === 'petHappy' || pose === 'celebrate1' || pose === 'celebrate2';
    const isJump = pose === 'celebrate1';
    const isEatOpen = pose === 'eat1';
    const isEatChew = pose === 'eat2';
    const isBlink = pose === 'sitBlink';
    const isSit = pose === 'sit' || pose === 'sitBlink';

    if (species === 'penguin') {
      const topY = headY;
      const bodyH = pose === 'sleep2' ? 10 : pose === 'sleep1' ? 11 : isSquish ? 12 : 14;
      const bLeft = isSquish ? 5 : 6;
      const bW = isSquish ? 14 : 12;

      if (!isSleep) {
        rect(bLeft - 2, topY + bodyH - 4, 2, 2, 's');
      }

      rect(bLeft + 2, topY, bW - 4, 1, 'f');
      rect(bLeft + 1, topY + 1, bW - 2, 2, 'f');
      rect(bLeft, topY + 3, bW, bodyH - 4, 'f');
      rect(bLeft + 1, topY + bodyH - 1, bW - 2, 1, 'f');
      rect(bLeft + 3, topY + 1, bW - 6, 1, 'l');

      const faceTop = topY + 3;
      rect(bLeft + 2, faceTop, 3, 2, 'b');
      rect(bLeft + bW - 5, faceTop, 3, 2, 'b');
      rect(bLeft + 1, faceTop + 1, bW - 2, bodyH - 5, 'b');
      rect(bLeft + 2, topY + bodyH - 2, bW - 4, 1, 'b');

      const wingUp = isJump || pose === 'celebrate2' || pose === 'petHappy';
      const wingMid = pose === 'walk1' || pose === 'focus2';
      if (isSleep) {
        rect(bLeft - 1, topY + 5, 2, 4, 's');
        rect(bLeft + bW - 1, topY + 5, 2, 4, 's');
      } else if (wingUp) {
        rect(bLeft - 2, topY + 5, 2, 3, 'f');
        px(bLeft - 3, topY + 5, 'f');
        rect(bLeft + bW, topY + 5, 2, 3, 'f');
        px(bLeft + bW + 2, topY + 5, 'f');
      } else if (wingMid) {
        rect(bLeft - 2, topY + 7, 2, 3, 'f');
        rect(bLeft + bW, topY + 6, 2, 3, 'f');
      } else {
        rect(bLeft - 1, topY + 7, 2, 4, 's');
        rect(bLeft + bW - 1, topY + 7, 2, 4, 's');
      }

      const footY = topY + bodyH;
      if (isSleep) {
        rect(bLeft + 2, footY - 1, 2, 1, 'm');
        rect(bLeft + bW - 4, footY - 1, 2, 1, 'm');
      } else if (pose === 'walk1') {
        rect(bLeft + 1, footY, 3, 2, 'm');
        rect(bLeft + bW - 4, footY - 1, 3, 2, 'o');
      } else if (pose === 'walk2') {
        rect(bLeft + 2, footY - 1, 3, 2, 'o');
        rect(bLeft + bW - 4, footY, 3, 2, 'm');
      } else {
        rect(bLeft + 2, footY, 3, 1, 'm');
        rect(bLeft + bW - 5, footY, 3, 1, 'm');
      }

      if (isFocus) {
        rect(bLeft + 2, topY - 1, bW - 4, 1, 'q');
        px(bLeft + 1, topY, 'q');
        px(bLeft + bW - 2, topY, 'q');
        rect(bLeft - 1, topY + 3, 2, 3, 'q');
        rect(bLeft + bW - 1, topY + 3, 2, 3, 'q');
      }

      const pEyeY = topY + 4;
      const pLx = bLeft + 2;
      const pRx = bLeft + bW - 4;
      if (isSleep || isBlink) {
        rect(pLx, pEyeY + 1, 2, 1, 'e');
        rect(pRx, pEyeY + 1, 2, 1, 'e');
      } else if (isHappy || isSquish) {
        px(pLx, pEyeY + 1, 'e'); px(pLx + 1, pEyeY, 'e'); px(pLx + 2, pEyeY + 1, 'e');
        px(pRx - 1, pEyeY + 1, 'e'); px(pRx, pEyeY, 'e'); px(pRx + 1, pEyeY + 1, 'e');
      } else {
        rect(pLx, pEyeY, 2, 2, 'e'); px(pLx, pEyeY, 'h');
        rect(pRx, pEyeY, 2, 2, 'e'); px(pRx, pEyeY, 'h');
      }

      px(bLeft + 1, pEyeY + 2, 'p'); px(bLeft + 2, pEyeY + 2, 'p');
      px(bLeft + bW - 3, pEyeY + 2, 'p'); px(bLeft + bW - 2, pEyeY + 2, 'p');

      const pMid = Math.floor(bLeft + bW / 2);
      if (isEatOpen) {
        rect(pMid - 1, pEyeY + 1, 2, 1, 'm');
        rect(pMid - 1, pEyeY + 2, 2, 1, 'p');
        rect(pMid - 1, pEyeY + 3, 2, 1, 'o');
      } else if (isEatChew) {
        rect(pMid - 1, pEyeY + 2, 2, 1, 'm');
        px(bLeft + 1, pEyeY + 3, 'p'); px(bLeft + bW - 2, pEyeY + 3, 'p');
      } else {
        rect(pMid - 1, pEyeY + 2, 2, 1, 'm');
        px(pMid, pEyeY + 3, 'o');
      }
    } else {
      const isCat = species === 'cat';
      const isDog = species === 'dog';
      const isPanda = species === 'redPanda';

      const tailLift = pose === 'walk1' || pose === 'sit' || isHappy || pose === 'celebrate2' ? -1 : 0;
      if (!isSleep) {
        const ty = 15 + tailLift;
        if (isCat) {
          px(6, ty + 3, 'f'); px(5, ty + 3, 'f');
          px(4, ty + 2, 'f'); px(4, ty + 1, 'f');
          px(3, ty, 'f'); px(4, ty, 'b'); px(3, ty - 1, 'b');
        } else if (isDog) {
          rect(3, ty, 3, 3, 'f');
          px(4, ty + 1, 'b');
          px(6, ty + 2, 'f');
          px(5, ty + 3, 'f');
          px(3, ty, 'l');
        } else {
          rect(1, ty + 1, 6, 4, 'f');
          rect(2, ty, 4, 2, 'f');
          rect(2, ty + 1, 1, 4, 'l');
          rect(4, ty + 1, 1, 4, 'l');
        }
      }

      const hH = isSquish ? 9 : 10;
      const bodyY = headY + hH;
      if (isSleep) {
        const slY = pose === 'sleep2' ? 16 : 15;
        rect(4, slY, 16, 21 - slY, 'f');
        rect(6, slY - 1, 12, 1, 'f');
        rect(7, slY + 2, 9, 19 - slY, 'b');
        if (isPanda) {
          rect(3, slY + 2, 5, 3, 'f');
          px(4, slY + 2, 'l'); px(4, slY + 3, 'l'); px(6, slY + 3, 'l');
        } else if (isDog) {
          rect(3, slY + 1, 3, 3, 'f'); px(4, slY + 2, 'b');
        }
      } else {
        const bH = isSquish ? 5 : 6;
        const bX = isSquish ? 6 : 7;
        const bW2 = isSquish ? 12 : 10;
        rect(bX, bodyY, bW2, bH, 'f');
        rect(bX + 2, bodyY + 1, bW2 - 4, bH - 2, 'b');

        const pawCol = isPanda ? 's' : isDog ? 'b' : 'f';
        const footY2 = bodyY + bH;
        if (pose === 'walk1') {
          rect(7, footY2, 2, 2, pawCol);
          rect(15, footY2 - 1, 2, 2, pawCol);
        } else if (pose === 'walk2') {
          rect(8, footY2 - 1, 2, 2, pawCol);
          rect(14, footY2, 2, 2, pawCol);
        } else if (isSit || isFocus) {
          rect(8, footY2 - 1, 2, 2, pawCol);
          rect(14, footY2 - 1, 2, 2, pawCol);
        } else if (isJump || pose === 'celebrate2') {
          rect(5, bodyY + 1, 2, 2, pawCol);
          rect(17, bodyY + 1, 2, 2, pawCol);
          rect(8, footY2, 2, 1, pawCol);
          rect(14, footY2, 2, 1, pawCol);
        } else {
          rect(8, footY2, 2, 1, pawCol);
          rect(14, footY2, 2, 1, pawCol);
        }

        if (isFocus) {
          const tapOff = pose === 'focus2' ? -1 : 0;
          rect(16, bodyY + 2 + tapOff, 2, 2, pawCol);
        }
      }

      const hX = isSquish ? 4 : 5;
      const hW = isSquish ? 16 : 14;
      rect(hX + 1, headY, hW - 2, hH, 'f');
      rect(hX, headY + 2, hW, hH - 3, 'f');
      rect(hX + 3, headY + 1, hW - 6, 1, 'l');

      if (isCat) {
        rect(hX + 1, headY - 2, 3, 2, 'f'); px(hX + 2, headY - 3, 'f'); px(hX + 2, headY - 1, 'p');
        rect(hX + hW - 4, headY - 2, 3, 2, 'f'); px(hX + hW - 3, headY - 3, 'f'); px(hX + hW - 3, headY - 1, 'p');
        px(10, headY, 's'); px(12, headY, 's'); px(14, headY, 's'); px(12, headY + 1, 's');
      } else if (isDog) {
        rect(hX, headY - 2, 3, 2, 'f'); px(hX + 1, headY - 3, 'f'); px(hX + 1, headY - 1, 'l');
        rect(hX + hW - 3, headY - 2, 3, 2, 'f'); px(hX + hW - 2, headY - 3, 'f'); px(hX + hW - 2, headY - 1, 'l');
        rect(hX + 1, headY + 6, hW - 2, hH - 6, 'b');
        rect(hX + 4, headY + 5, hW - 8, 1, 'b');
        rect(hX + 3, headY + 2, 2, 1, 'b');
        rect(hX + hW - 5, headY + 2, 2, 1, 'b');
      } else {
        rect(hX - 1, headY - 2, 4, 4, 'b'); rect(hX, headY - 1, 2, 2, 'f');
        rect(hX + hW - 3, headY - 2, 4, 4, 'b'); rect(hX + hW - 2, headY - 1, 2, 2, 'f');
        rect(hX + 1, headY + 5, hW - 2, hH - 5, 'b');
        rect(hX + 3, headY + 4, hW - 6, 1, 'b');
        px(hX + 3, headY + 2, 'b'); px(hX + hW - 4, headY + 2, 'b');
      }

      const eyeY = headY + 4;
      const lx = hX + 3;
      const rx = hX + hW - 5;
      if (isSleep || isBlink) {
        rect(lx, eyeY + 1, 2, 1, 'e');
        rect(rx, eyeY + 1, 2, 1, 'e');
      } else if (isHappy || isSquish) {
        px(lx, eyeY + 1, 'e'); px(lx + 1, eyeY, 'e'); px(lx + 2, eyeY + 1, 'e');
        px(rx - 1, eyeY + 1, 'e'); px(rx, eyeY, 'e'); px(rx + 1, eyeY + 1, 'e');
      } else {
        rect(lx, eyeY, 2, 2, 'e'); px(lx, eyeY, 'h');
        rect(rx, eyeY, 2, 2, 'e'); px(rx, eyeY, 'h');
      }

      px(hX + 1, eyeY + 2, 'p'); px(hX + 2, eyeY + 2, 'p');
      px(hX + hW - 3, eyeY + 2, 'p'); px(hX + hW - 2, eyeY + 2, 'p');

      const midX = Math.floor(hX + hW / 2);
      px(midX, eyeY + 2, 'm');
      if (isDog) px(midX - 1, eyeY + 2, 'm');
      if (isEatOpen) {
        rect(midX - 1, eyeY + 3, 2, 2, 'p');
        px(midX, eyeY + 3, 'e');
      } else if (isEatChew) {
        px(midX - 1, eyeY + 3, 'k'); px(midX + 1, eyeY + 3, 'k');
        px(hX + 1, eyeY + 3, 'l'); px(hX + hW - 2, eyeY + 3, 'l');
      } else {
        px(midX - 1, eyeY + 3, 'k'); px(midX + 1, eyeY + 3, 'k');
      }
    }

    // 1px automatic warm silhouette outline
    const out = g.map(function (row) { return row.slice(); });
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let y = 0; y < SPRITE_SIZE; y++) {
      for (let x = 0; x < SPRITE_SIZE; x++) {
        if (g[y][x] === '.') {
          for (let d = 0; d < 4; d++) {
            const nx = x + dirs[d][0];
            const ny = y + dirs[d][1];
            if (nx >= 0 && nx < SPRITE_SIZE && ny >= 0 && ny < SPRITE_SIZE && g[ny][nx] !== '.') {
              out[y][x] = 'k';
              break;
            }
          }
        }
      }
    }
    return Object.freeze(out.map(function (row) { return row.join(''); }));
  }

  /* Pre-baked frozen 24x24 frames, anchors & 18x18 mini heads */
  const FRAMES = {};
  const ANCHORS = {};
  const MINI_HEADS = {};

  SPECIES_IDS.forEach(function (sp) {
    const spFrames = {};
    const spAnchors = {};
    POSES.forEach(function (pose) {
      spFrames[pose] = buildPetFrameGrid(sp, pose);
      spAnchors[pose] = getPoseMetrics(sp, pose);
    });
    FRAMES[sp] = Object.freeze(spFrames);
    ANCHORS[sp] = Object.freeze(spAnchors);

    const stand = spFrames.stand;
    const startY = sp === 'penguin' ? 3 : 1;
    const miniRows = [];
    for (let y = 0; y < MINI_SIZE; y++) {
      const sy = startY + y;
      miniRows.push(sy >= 0 && sy < SPRITE_SIZE ? stand[sy].slice(3, 21) : '.'.repeat(MINI_SIZE));
    }
    MINI_HEADS[sp] = Object.freeze(miniRows);
  });
  Object.freeze(FRAMES);
  Object.freeze(ANCHORS);
  Object.freeze(MINI_HEADS);

  /* ======================================================================
     EXTRA 11 POSES × 4 SPECIES = 44 FRAMES (isolated from legacy 60 frames)
     ====================================================================== */
  function makeExtraGridHelpers() {
    const g = [];
    for (let r = 0; r < SPRITE_SIZE; r++) {
      g[r] = new Array(SPRITE_SIZE).fill('.');
    }
    function px(x, y, c) {
      const ix = Math.round(x);
      const iy = Math.round(y);
      if (ix >= 0 && ix < SPRITE_SIZE && iy >= 0 && iy < SPRITE_SIZE) {
        g[iy][ix] = c;
      }
    }
    function rect(x, y, w, h, c) {
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) px(x + i, y + j, c);
      }
    }
    return { g: g, px: px, rect: rect };
  }

  function applyExtraOutline(g) {
    const out = g.map(function (row) { return row.slice(); });
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let y = 0; y < SPRITE_SIZE; y++) {
      for (let x = 0; x < SPRITE_SIZE; x++) {
        if (g[y][x] === '.') {
          for (let d = 0; d < 4; d++) {
            const nx = x + dirs[d][0];
            const ny = y + dirs[d][1];
            if (nx >= 0 && nx < SPRITE_SIZE && ny >= 0 && ny < SPRITE_SIZE && g[ny][nx] !== '.') {
              out[y][x] = 'k';
              break;
            }
          }
        }
      }
    }
    return Object.freeze(out.map(function (row) { return row.join(''); }));
  }

  /* 专门绘制伸懒腰 & 4 物种招牌动作（sig1 / sig2） */
  function buildSpecialExtraFrame(species, pose) {
    const helpers = makeExtraGridHelpers();
    const g = helpers.g;
    const px = helpers.px;
    const rect = helpers.rect;
    const isSecond = pose === 'stretch2' || pose === 'sig2';

    // 1) 伸懒腰（stretch1 / stretch2）
    if (pose === 'stretch1' || pose === 'stretch2') {
      if (species === 'penguin') {
        const topY = isSecond ? 5 : 6;
        const bLeft = 7;
        const bW = 10;
        const bH = isSecond ? 15 : 14;
        rect(bLeft + 1, topY, bW - 2, bH, 'f');
        rect(bLeft, topY + 2, bW, bH - 3, 'f');
        rect(bLeft + 2, topY + 1, bW - 4, 1, 'l');
        rect(bLeft + 2, topY + 3, bW - 4, bH - 4, 'b');
        rect(bLeft - 3, topY + (isSecond ? 2 : 4), 3, 3, 'f');
        px(bLeft - 4, topY + (isSecond ? 1 : 3), 'f');
        rect(bLeft + bW, topY + (isSecond ? 2 : 4), 3, 3, 'f');
        px(bLeft + bW + 3, topY + (isSecond ? 1 : 3), 'f');
        px(bLeft + 2, topY + 4, 'e');
        px(bLeft + 3, topY + 3, 'e');
        px(bLeft + bW - 4, topY + 3, 'e');
        px(bLeft + bW - 3, topY + 4, 'e');
        px(bLeft + 1, topY + 6, 'p');
        px(bLeft + bW - 2, topY + 6, 'p');
        rect(11, topY + 5, 2, 1, 'm');
        rect(bLeft + 1, 20, 3, 1, 'm');
        rect(bLeft + bW - 4, 20, 3, 1, 'm');
        return applyExtraOutline(g);
      }
      const pawCol = species === 'redPanda' ? 's' : species === 'dog' ? 'b' : 'f';
      const arch = isSecond ? 1 : 0;
      rect(4, 13 - arch, 9, 6 + arch, 'f');
      rect(6, 15, 6, 4, 'b');
      if (species === 'redPanda') {
        rect(1, 10 - arch, 4, 5, 'f');
        rect(2, 11 - arch, 1, 4, 'l');
      } else if (species === 'dog') {
        rect(2, 11 - arch, 3, 3, 'f');
        px(3, 12 - arch, 'b');
      } else {
        px(3, 13 - arch, 'f');
        px(2, 12 - arch, 'f');
        px(2, 11 - arch, 'b');
        px(3, 10 - arch, 'b');
      }
      rect(5, 19, 2, 2, pawCol);
      rect(14, 19, 6, 2, pawCol);
      const hY = 9 + arch;
      rect(10, hY, 11, 9, 'f');
      rect(9, hY + 2, 13, 6, 'f');
      rect(12, hY + 1, 7, 1, 'l');
      if (species === 'cat') {
        rect(11, hY - 2, 2, 2, 'f');
        px(11, hY - 1, 'p');
        rect(18, hY - 2, 2, 2, 'f');
        px(19, hY - 1, 'p');
        px(15, hY, 's');
        px(16, hY + 1, 's');
      } else if (species === 'dog') {
        rect(10, hY - 2, 3, 2, 'f');
        rect(18, hY - 2, 3, 2, 'f');
        rect(11, hY + 5, 10, 4, 'b');
      } else {
        rect(9, hY - 2, 3, 3, 'b');
        px(10, hY - 1, 'f');
        rect(19, hY - 2, 3, 3, 'b');
        px(20, hY - 1, 'f');
        rect(11, hY + 5, 10, 4, 'b');
      }
      rect(12, hY + 4, 2, 1, 'e');
      rect(17, hY + 4, 2, 1, 'e');
      px(11, hY + 6, 'p');
      px(19, hY + 6, 'p');
      px(15, hY + 6, 'm');
      return applyExtraOutline(g);
    }

    // 2) 奶油小猫招牌：翻肚皮打滚 / 踩奶（sig1 / sig2）
    if (species === 'cat') {
      const tilt = isSecond ? 1 : 0;
      rect(5, 14, 14, 7, 'f');
      rect(7, 13, 10, 2, 'b');
      rect(7, 15, 10, 4, 'b');
      rect(8, 10 + tilt, 2, 3, 'f');
      px(8, 10 + tilt, 'p');
      rect(11, 11 - tilt, 2, 3, 'f');
      px(12, 11 - tilt, 'p');
      rect(15, 10 + tilt, 2, 3, 'f');
      px(16, 10 + tilt, 'p');
      rect(3, 10 + tilt, 9, 9, 'f');
      rect(2, 12 + tilt, 11, 6, 'f');
      rect(3, 8 + tilt, 2, 2, 'f');
      px(3, 9 + tilt, 'p');
      rect(9, 8 + tilt, 2, 2, 'f');
      px(10, 9 + tilt, 'p');
      px(6, 10 + tilt, 's');
      px(7, 11 + tilt, 's');
      px(4, 14 + tilt, 'e');
      px(5, 13 + tilt, 'e');
      px(6, 14 + tilt, 'e');
      px(8, 14 + tilt, 'e');
      px(9, 13 + tilt, 'e');
      px(10, 14 + tilt, 'e');
      px(4, 15 + tilt, 'p');
      px(10, 15 + tilt, 'p');
      px(7, 15 + tilt, 'm');
      px(19, 15 - tilt, 'f');
      px(20, 14 - tilt, 'f');
      px(20, 13 - tilt, 'b');
      return applyExtraOutline(g);
    }

    // 3) 焦糖柴犬招牌：兴奋原地转圈摇尾（sig1 / sig2）
    if (species === 'dog') {
      const lift = isSecond ? 1 : 0;
      rect(isSecond ? 1 : 2, 11 - lift, 5, 4, 'f');
      rect(isSecond ? 2 : 3, 12 - lift, 2, 2, 'b');
      px(2, 11 - lift, 'l');
      rect(6, 14 - lift, 12, 6, 'f');
      rect(8, 16 - lift, 8, 4, 'b');
      rect(5, 19 - (isSecond ? 1 : 0), 3, 2, 'b');
      rect(16, 18 + (isSecond ? 1 : 0), 3, 2, 'b');
      const hY = 5 - lift;
      rect(7, hY, 12, 9, 'f');
      rect(6, hY + 2, 14, 6, 'f');
      rect(6, hY - 2, 3, 2, 'f');
      px(7, hY - 3, 'f');
      rect(16, hY - 2, 3, 2, 'f');
      px(17, hY - 3, 'f');
      rect(8, hY + 5, 10, 4, 'b');
      px(9, hY + 2, 'b');
      px(16, hY + 2, 'b');
      px(9, hY + 4, 'e');
      px(10, hY + 3, 'e');
      px(11, hY + 4, 'e');
      px(14, hY + 4, 'e');
      px(15, hY + 3, 'e');
      px(16, hY + 4, 'e');
      px(8, hY + 6, 'p');
      px(17, hY + 6, 'p');
      rect(12, hY + 5, 2, 1, 'm');
      rect(12, hY + 7, 2, 2, 'p');
      return applyExtraOutline(g);
    }

    // 4) 暖栗小熊猫招牌：立起高举双爪卖萌威吓（sig1 / sig2）
    if (species === 'redPanda') {
      const wave = isSecond ? -1 : 0;
      rect(1, 15, 7, 5, 'f');
      rect(2, 15, 1, 5, 'l');
      rect(4, 15, 1, 5, 'l');
      rect(8, 12, 8, 8, 'f');
      rect(10, 13, 4, 6, 'b');
      rect(8, 19, 3, 2, 's');
      rect(13, 19, 3, 2, 's');
      rect(3, 6 + wave, 4, 3, 's');
      rect(5, 9 + wave, 3, 3, 's');
      rect(17, 6 - wave, 4, 3, 's');
      rect(16, 9 - wave, 3, 3, 's');
      const hY = 4;
      rect(6, hY, 12, 9, 'f');
      rect(5, hY + 2, 14, 6, 'f');
      rect(4, hY - 2, 4, 4, 'b');
      rect(5, hY - 1, 2, 2, 'f');
      rect(16, hY - 2, 4, 4, 'b');
      rect(17, hY - 1, 2, 2, 'f');
      rect(6, hY + 5, 12, 4, 'b');
      px(8, hY + 2, 'b');
      px(15, hY + 2, 'b');
      rect(8, hY + 3, 2, 2, 'e');
      px(8, hY + 3, 'h');
      rect(14, hY + 3, 2, 2, 'e');
      px(14, hY + 3, 'h');
      px(6, hY + 6, 'p');
      px(17, hY + 6, 'p');
      px(11, hY + 6, 'm');
      px(12, hY + 6, 'm');
      rect(11, hY + 7, 2, 1, 'p');
      return applyExtraOutline(g);
    }

    // 5) 雾蓝小企鹅招牌：肚皮贴桌滑行（sig1 / sig2）
    const flap = isSecond ? -1 : 1;
    rect(4, 14, 15, 6, 'f');
    rect(6, 13, 11, 2, 'f');
    rect(8, 14, 7, 1, 'l');
    rect(5, 18, 14, 3, 'b');
    rect(13, 10, 7, 7, 'f');
    rect(15, 12, 5, 5, 'b');
    px(16, 13, 'e');
    px(17, 12, 'e');
    px(18, 13, 'e');
    px(16, 15, 'p');
    rect(20, 13, 2, 2, 'm');
    px(21, 14, 'o');
    rect(7, 12 + flap, 5, 2, 's');
    px(6, 11 + flap, 'f');
    rect(2, 17 - flap, 3, 2, 'm');
    rect(2, 19, 2, 1, 'o');
    return applyExtraOutline(g);
  }

  function buildExtraCoreFrame(species, pose) {
    const helpers = makeExtraGridHelpers();
    const g = helpers.g;
    const px = helpers.px;
    const rect = helpers.rect;
    const m = getPoseMetrics(species, pose);
    const headY = m.headY;
    const isFocus = pose === 'focus1' || pose === 'focus2' || pose === 'focusBlink';
    const isSquish = pose === 'petSquish';
    const isHappy =
      pose === 'petHappy' ||
      pose === 'celebrate1' ||
      pose === 'celebrate2' ||
      pose === 'heartPose' ||
      pose === 'parade1' ||
      pose === 'parade2';
    const isJump = pose === 'celebrate1' || pose === 'parade1';
    const isEatOpen = pose === 'eat1';
    const isEatChew = pose === 'eat2';
    const isBlink = pose === 'sitBlink' || pose === 'focusBlink' || pose === 'yawn';
    const isSit = pose === 'sit' || pose === 'sitBlink' || pose === 'yawn';
    const isPeekL = pose === 'peekL';
    const isPeekR = pose === 'peekR';
    const isHeart = pose === 'heartPose';
    const isYawn = pose === 'yawn';
    const isParade = pose === 'parade1' || pose === 'parade2';

    if (species === 'penguin') {
      const topY = headY;
      const bodyH = 14;
      const bLeft = 6;
      const bW = 12;

      rect(bLeft - 2, topY + bodyH - 4, 2, 2, 's');
      rect(bLeft + 2, topY, bW - 4, 1, 'f');
      rect(bLeft + 1, topY + 1, bW - 2, 2, 'f');
      rect(bLeft, topY + 3, bW, bodyH - 4, 'f');
      rect(bLeft + 1, topY + bodyH - 1, bW - 2, 1, 'f');
      rect(bLeft + 3, topY + 1, bW - 6, 1, 'l');

      const faceTop = topY + 3;
      rect(bLeft + 2, faceTop, 3, 2, 'b');
      rect(bLeft + bW - 5, faceTop, 3, 2, 'b');
      rect(bLeft + 1, faceTop + 1, bW - 2, bodyH - 5, 'b');
      rect(bLeft + 2, topY + bodyH - 2, bW - 4, 1, 'b');

      const wingUp = isJump || pose === 'celebrate2' || pose === 'petHappy' || isParade;
      const wingMid = pose === 'walk1' || pose === 'focus2';
      if (isHeart) {
        rect(bLeft + 1, topY + 8, 3, 3, 'f');
        rect(bLeft + bW - 4, topY + 8, 3, 3, 'f');
        px(11, topY + 9, 'c');
        px(13, topY + 9, 'c');
        rect(11, topY + 10, 3, 1, 'c');
        px(12, topY + 11, 'c');
      } else if (wingUp) {
        rect(bLeft - 2, topY + 4, 2, 3, 'f');
        px(bLeft - 3, topY + 4, 'f');
        rect(bLeft + bW, topY + 4, 2, 3, 'f');
        px(bLeft + bW + 2, topY + 4, 'f');
        if (isParade) {
          px(bLeft - 3, topY + 3, 'g');
          px(bLeft + bW + 2, topY + 3, 'g');
        }
      } else if (wingMid) {
        rect(bLeft - 2, topY + 7, 2, 3, 'f');
        rect(bLeft + bW, topY + 6, 2, 3, 'f');
      } else {
        rect(bLeft - 1, topY + 7, 2, 4, 's');
        rect(bLeft + bW - 1, topY + 7, 2, 4, 's');
      }

      const footY = topY + bodyH;
      if (pose === 'walk1' || pose === 'parade2') {
        rect(bLeft + 1, footY, 3, 2, 'm');
        rect(bLeft + bW - 4, footY - 1, 3, 2, 'o');
      } else if (pose === 'walk2') {
        rect(bLeft + 2, footY - 1, 3, 2, 'o');
        rect(bLeft + bW - 4, footY, 3, 2, 'm');
      } else {
        rect(bLeft + 2, footY, 3, 1, 'm');
        rect(bLeft + bW - 5, footY, 3, 1, 'm');
      }

      if (isFocus) {
        const beatShift = pose === 'focus2' ? -1 : 0;
        rect(bLeft + 2, topY - 1 + beatShift, bW - 4, 1, 'q');
        px(bLeft + 1, topY + beatShift, 'q');
        px(bLeft + bW - 2, topY + beatShift, 'q');
        rect(bLeft - 1, topY + 3, 2, 3, 'q');
        rect(bLeft + bW - 1, topY + 3, 2, 3, 'q');
      }

      const pEyeY = topY + 4;
      const pLx = bLeft + 2;
      const pRx = bLeft + bW - 4;
      if (isBlink) {
        rect(pLx, pEyeY + 1, 2, 1, 'e');
        rect(pRx, pEyeY + 1, 2, 1, 'e');
      } else if (isHappy || isSquish) {
        px(pLx, pEyeY + 1, 'e');
        px(pLx + 1, pEyeY, 'e');
        px(pLx + 2, pEyeY + 1, 'e');
        px(pRx - 1, pEyeY + 1, 'e');
        px(pRx, pEyeY, 'e');
        px(pRx + 1, pEyeY + 1, 'e');
      } else {
        const shift = isPeekL ? -1 : isPeekR ? 1 : 0;
        rect(pLx + shift, pEyeY, 2, 2, 'e');
        px(pLx + shift + (isPeekR ? 1 : 0), pEyeY, 'h');
        rect(pRx + shift, pEyeY, 2, 2, 'e');
        px(pRx + shift + (isPeekR ? 1 : 0), pEyeY, 'h');
      }

      px(bLeft + 1, pEyeY + 2, 'p');
      px(bLeft + 2, pEyeY + 2, 'p');
      px(bLeft + bW - 3, pEyeY + 2, 'p');
      px(bLeft + bW - 2, pEyeY + 2, 'p');

      const pMid = Math.floor(bLeft + bW / 2);
      if (isEatOpen || isYawn) {
        rect(pMid - 1, pEyeY + 1, 2, 1, 'm');
        rect(pMid - 1, pEyeY + 2, 2, 2, 'p');
        px(pMid, pEyeY + 2, 'e');
        rect(pMid - 1, pEyeY + 4, 2, 1, 'o');
      } else if (isEatChew) {
        rect(pMid - 1, pEyeY + 2, 2, 1, 'm');
        px(bLeft + 1, pEyeY + 3, 'p');
        px(bLeft + bW - 2, pEyeY + 3, 'p');
      } else {
        rect(pMid - 1, pEyeY + 2, 2, 1, 'm');
        px(pMid, pEyeY + 3, 'o');
      }
      return applyExtraOutline(g);
    }

    // 四足物种（cat / dog / redPanda）
    const isCat = species === 'cat';
    const isDog = species === 'dog';
    const isPanda = species === 'redPanda';
    const tailLift = pose === 'walk1' || pose === 'sit' || isHappy || pose === 'celebrate2' ? -1 : 0;
    const ty = 15 + tailLift;
    if (isCat) {
      px(6, ty + 3, 'f');
      px(5, ty + 3, 'f');
      px(4, ty + 2, 'f');
      px(4, ty + 1, 'f');
      px(3, ty, 'f');
      px(4, ty, 'b');
      px(3, ty - 1, 'b');
    } else if (isDog) {
      rect(3, ty, 3, 3, 'f');
      px(4, ty + 1, 'b');
      px(6, ty + 2, 'f');
      px(5, ty + 3, 'f');
      px(3, ty, 'l');
    } else {
      rect(1, ty + 1, 6, 4, 'f');
      rect(2, ty, 4, 2, 'f');
      rect(2, ty + 1, 1, 4, 'l');
      rect(4, ty + 1, 1, 4, 'l');
    }

    const hH = 10;
    const bodyY = headY + hH;
    const bH = 6;
    const bX = 7;
    const bW2 = 10;
    rect(bX, bodyY, bW2, bH, 'f');
    rect(bX + 2, bodyY + 1, bW2 - 4, bH - 2, 'b');

    const pawCol = isPanda ? 's' : isDog ? 'b' : 'f';
    const footY2 = bodyY + bH;
    if (isHeart) {
      rect(8, footY2, 2, 1, pawCol);
      rect(14, footY2, 2, 1, pawCol);
      rect(8, bodyY + 2, 2, 2, pawCol);
      rect(14, bodyY + 2, 2, 2, pawCol);
      px(11, bodyY + 1, 'c');
      px(13, bodyY + 1, 'c');
      rect(11, bodyY + 2, 3, 1, 'c');
      px(12, bodyY + 3, 'c');
    } else if (pose === 'walk1') {
      rect(7, footY2, 2, 2, pawCol);
      rect(15, footY2 - 1, 2, 2, pawCol);
    } else if (pose === 'walk2') {
      rect(8, footY2 - 1, 2, 2, pawCol);
      rect(14, footY2, 2, 2, pawCol);
    } else if (isSit || isFocus) {
      rect(8, footY2 - 1, 2, 2, pawCol);
      rect(14, footY2 - 1, 2, 2, pawCol);
    } else if (isJump || pose === 'celebrate2' || isParade) {
      rect(5, bodyY + (pose === 'parade2' ? 0 : 1), 2, 2, pawCol);
      rect(17, bodyY + (pose === 'parade1' ? 0 : 1), 2, 2, pawCol);
      rect(8, footY2, 2, 1, pawCol);
      rect(14, footY2, 2, 1, pawCol);
    } else {
      rect(8, footY2, 2, 1, pawCol);
      rect(14, footY2, 2, 1, pawCol);
    }

    if (isFocus) {
      const tapOff = pose === 'focus2' ? -1 : 0;
      rect(16, bodyY + 2 + tapOff, 2, 2, pawCol);
    }
    if (isYawn) {
      rect(14, bodyY - 1, 2, 2, pawCol);
    }

    const hX = 5;
    const hW = 14;
    rect(hX + 1, headY, hW - 2, hH, 'f');
    rect(hX, headY + 2, hW, hH - 3, 'f');
    rect(hX + 3, headY + 1, hW - 6, 1, 'l');

    const earTwitch = isDog && pose === 'focus2' ? -1 : 0;
    if (isCat) {
      rect(hX + 1, headY - 2, 3, 2, 'f');
      px(hX + 2, headY - 3, 'f');
      px(hX + 2, headY - 1, 'p');
      rect(hX + hW - 4, headY - 2, 3, 2, 'f');
      px(hX + hW - 3, headY - 3, 'f');
      px(hX + hW - 3, headY - 1, 'p');
      px(10, headY, 's');
      px(12, headY, 's');
      px(14, headY, 's');
      px(12, headY + 1, 's');
    } else if (isDog) {
      rect(hX, headY - 2 + earTwitch, 3, 2, 'f');
      px(hX + 1, headY - 3 + earTwitch, 'f');
      px(hX + 1, headY - 1 + earTwitch, 'l');
      rect(hX + hW - 3, headY - 2, 3, 2, 'f');
      px(hX + hW - 2, headY - 3, 'f');
      px(hX + hW - 2, headY - 1, 'l');
      rect(hX + 1, headY + 6, hW - 2, hH - 6, 'b');
      rect(hX + 4, headY + 5, hW - 8, 1, 'b');
      rect(hX + 3, headY + 2, 2, 1, 'b');
      rect(hX + hW - 5, headY + 2, 2, 1, 'b');
    } else {
      rect(hX - 1, headY - 2, 4, 4, 'b');
      rect(hX, headY - 1, 2, 2, 'f');
      rect(hX + hW - 3, headY - 2, 4, 4, 'b');
      rect(hX + hW - 2, headY - 1, 2, 2, 'f');
      rect(hX + 1, headY + 5, hW - 2, hH - 5, 'b');
      rect(hX + 3, headY + 4, hW - 6, 1, 'b');
      px(hX + 3, headY + 2, 'b');
      px(hX + hW - 4, headY + 2, 'b');
    }

    const eyeY = headY + 4;
    const lx = hX + 3;
    const rx = hX + hW - 5;
    if (isBlink) {
      rect(lx, eyeY + 1, 2, 1, 'e');
      rect(rx, eyeY + 1, 2, 1, 'e');
    } else if (isHappy || isSquish) {
      px(lx, eyeY + 1, 'e');
      px(lx + 1, eyeY, 'e');
      px(lx + 2, eyeY + 1, 'e');
      px(rx - 1, eyeY + 1, 'e');
      px(rx, eyeY, 'e');
      px(rx + 1, eyeY + 1, 'e');
    } else {
      const shift = isPeekL ? -1 : isPeekR ? 1 : 0;
      rect(lx + shift, eyeY, 2, 2, 'e');
      px(lx + shift + (isPeekR ? 1 : 0), eyeY, 'h');
      rect(rx + shift, eyeY, 2, 2, 'e');
      px(rx + shift + (isPeekR ? 1 : 0), eyeY, 'h');
    }

    px(hX + 1, eyeY + 2, 'p');
    px(hX + 2, eyeY + 2, 'p');
    px(hX + hW - 3, eyeY + 2, 'p');
    px(hX + hW - 2, eyeY + 2, 'p');

    const midX = Math.floor(hX + hW / 2);
    px(midX, eyeY + 2, 'm');
    if (isDog) px(midX - 1, eyeY + 2, 'm');
    if (isEatOpen || isYawn) {
      rect(midX - 1, eyeY + 3, 3, 2, 'p');
      px(midX, eyeY + 3, 'e');
    } else if (isEatChew) {
      px(midX - 1, eyeY + 3, 'k');
      px(midX + 1, eyeY + 3, 'k');
      px(hX + 1, eyeY + 3, 'l');
      px(hX + hW - 2, eyeY + 3, 'l');
    } else if (isPeekL || isPeekR) {
      px(midX, eyeY + 3, 'e');
    } else {
      px(midX - 1, eyeY + 3, 'k');
      px(midX + 1, eyeY + 3, 'k');
    }

    return applyExtraOutline(g);
  }

  function buildExtraFrameGrid(species, pose) {
    if (pose === 'stretch1' || pose === 'stretch2' || pose === 'sig1' || pose === 'sig2') {
      return buildSpecialExtraFrame(species, pose);
    }
    return buildExtraCoreFrame(species, pose);
  }

  const EXTRA_FRAMES = {};
  const EXTRA_ANCHORS = {};
  SPECIES_IDS.forEach(function (sp) {
    const spFrames = {};
    const spAnchors = {};
    EXTRA_POSES.forEach(function (pose) {
      spFrames[pose] = buildExtraFrameGrid(sp, pose);
      spAnchors[pose] = getPoseMetrics(sp, pose);
    });
    EXTRA_FRAMES[sp] = Object.freeze(spFrames);
    EXTRA_ANCHORS[sp] = Object.freeze(spAnchors);
  });
  Object.freeze(EXTRA_FRAMES);
  Object.freeze(EXTRA_ANCHORS);

  /* ======================================================================
     V2 12 POSES × 4 SPECIES = 48 FRAMES (isolated from legacy 60 + extra 44)
     ====================================================================== */
  function getV2PoseMetrics(species, pose) {
    const isPenguin = species === 'penguin';
    let headY = isPenguin ? 6 : 5;
    let crownX = 9;
    let hideNeck = false;

    if (pose === 'groom1') {
      headY = isPenguin ? 7 : 6;
    } else if (pose === 'groom2') {
      headY = isPenguin ? 8 : 6;
    } else if (pose === 'wag1' || pose === 'wag2') {
      headY = 6;
      crownX = pose === 'wag1' ? 8 : 10;
    } else if (pose === 'pounce1') {
      headY = 8;
      if (!isPenguin) hideNeck = true;
    } else if (pose === 'pounce2') {
      headY = isPenguin ? 5 : 4;
    } else if (pose === 'purr1' || pose === 'purr2') {
      headY = 7;
    } else if (pose === 'nuzzle1') {
      headY = isPenguin ? 7 : 6;
      crownX = 8;
    } else if (pose === 'nuzzle2') {
      headY = isPenguin ? 7 : 6;
      crownX = 10;
    } else if (pose === 'dangle1' || pose === 'dangle2') {
      headY = isPenguin ? 5 : 4;
    }

    const neckY = Math.min(
      22,
      isPenguin
        ? headY + 9
        : pose === 'purr1' || pose === 'purr2'
          ? headY + 9
          : headY + 10
    );
    return Object.freeze({
      headY: headY,
      neckY: neckY,
      charmY: Math.min(23, neckY + 1),
      crownX: crownX,
      crownY: Math.max(0, headY - 3),
      mouthX: 12,
      mouthY: Math.min(23, headY + 7),
      isSleep: hideNeck,
    });
  }

  function drawV2FourLegHead(species, px, rect, hX, headY, hW, hH, opts) {
    const isCat = species === 'cat';
    const isDog = species === 'dog';
    const o = opts || {};
    const earDroop = o.earDroop || 0;
    const earTilt = o.earTilt || 0;
    const eyeMode = o.eyeMode || 'normal';
    const blushWide = o.blushWide || false;
    const mouthMode = o.mouthMode || 'normal';

    rect(hX + 1, headY, hW - 2, hH, 'f');
    rect(hX, headY + 2, hW, hH - 3, 'f');
    rect(hX + 3, headY + 1, hW - 6, 1, 'l');

    if (isCat) {
      rect(hX + 1, headY - 2 + earDroop, 3, 2, 'f');
      px(hX + 2, headY - 3 + earDroop, 'f');
      px(hX + 2, headY - 1 + earDroop, 'p');
      rect(hX + hW - 4, headY - 2 + earDroop + earTilt, 3, 2, 'f');
      px(hX + hW - 3, headY - 3 + earDroop + earTilt, 'f');
      px(hX + hW - 3, headY - 1 + earDroop + earTilt, 'p');
      px(hX + 5, headY, 's');
      px(hX + 7, headY, 's');
      px(hX + 9, headY, 's');
      px(hX + 7, headY + 1, 's');
    } else if (isDog) {
      rect(hX, headY - 2 + earDroop, 3, 2, 'f');
      px(hX + 1, headY - 3 + earDroop, 'f');
      px(hX + 1, headY - 1 + earDroop, 'l');
      rect(hX + hW - 3, headY - 2 + earDroop + earTilt, 3, 2, 'f');
      px(hX + hW - 2, headY - 3 + earDroop + earTilt, 'f');
      px(hX + hW - 2, headY - 1 + earDroop + earTilt, 'l');
      rect(hX + 1, headY + 6, hW - 2, hH - 6, 'b');
      rect(hX + 4, headY + 5, hW - 8, 1, 'b');
      rect(hX + 3, headY + 2, 2, 1, 'b');
      rect(hX + hW - 5, headY + 2, 2, 1, 'b');
    } else {
      rect(hX - 1, headY - 2 + earDroop, 4, 4, 'b');
      rect(hX, headY - 1 + earDroop, 2, 2, 'f');
      rect(hX + hW - 3, headY - 2 + earDroop + earTilt, 4, 4, 'b');
      rect(hX + hW - 2, headY - 1 + earDroop + earTilt, 2, 2, 'f');
      rect(hX + 1, headY + 5, hW - 2, hH - 5, 'b');
      rect(hX + 3, headY + 4, hW - 6, 1, 'b');
      px(hX + 3, headY + 2, 'b');
      px(hX + hW - 4, headY + 2, 'b');
    }

    const eyeY = headY + 4;
    const lx = hX + 3;
    const rx = hX + hW - 5;
    if (eyeMode === 'blink') {
      rect(lx, eyeY + 1, 2, 1, 'e');
      rect(rx, eyeY + 1, 2, 1, 'e');
    } else if (eyeMode === 'happy' || eyeMode === 'squish') {
      px(lx, eyeY + 1, 'e');
      px(lx + 1, eyeY, 'e');
      px(lx + 2, eyeY + 1, 'e');
      px(rx - 1, eyeY + 1, 'e');
      px(rx, eyeY, 'e');
      px(rx + 1, eyeY + 1, 'e');
    } else if (eyeMode === 'peekL') {
      rect(lx - 1, eyeY, 2, 2, 'e');
      px(lx - 1, eyeY, 'h');
      rect(rx - 1, eyeY, 2, 2, 'e');
      px(rx - 1, eyeY, 'h');
    } else if (eyeMode === 'peekR') {
      rect(lx + 1, eyeY, 2, 2, 'e');
      px(lx + 2, eyeY, 'h');
      rect(rx + 1, eyeY, 2, 2, 'e');
      px(rx + 2, eyeY, 'h');
    } else if (eyeMode === 'wide') {
      rect(lx, eyeY - 1, 2, 3, 'e');
      px(lx, eyeY - 1, 'h');
      rect(rx, eyeY - 1, 2, 3, 'e');
      px(rx, eyeY - 1, 'h');
    } else if (eyeMode === 'intense') {
      rect(lx, eyeY, 2, 2, 'e');
      px(lx + 1, eyeY, 'h');
      rect(rx, eyeY, 2, 2, 'e');
      px(rx + 1, eyeY, 'h');
    } else {
      rect(lx, eyeY, 2, 2, 'e');
      px(lx, eyeY, 'h');
      rect(rx, eyeY, 2, 2, 'e');
      px(rx, eyeY, 'h');
    }

    px(hX + 1, eyeY + 2, 'p');
    px(hX + 2, eyeY + 2, 'p');
    px(hX + hW - 3, eyeY + 2, 'p');
    px(hX + hW - 2, eyeY + 2, 'p');
    if (blushWide) {
      px(hX + 3, eyeY + 2, 'p');
      px(hX + hW - 4, eyeY + 2, 'p');
    }

    const midX = Math.floor(hX + hW / 2);
    px(midX, eyeY + 2, 'm');
    if (isDog) px(midX - 1, eyeY + 2, 'm');
    if (mouthMode === 'yawn') {
      rect(midX - 1, eyeY + 3, 2, 2, 'p');
    } else if (mouthMode === 'surprise') {
      px(midX, eyeY + 3, 'p');
    } else if (mouthMode === 'smile') {
      px(midX - 1, eyeY + 3, 'k');
      px(midX, eyeY + 4, 'p');
      px(midX + 1, eyeY + 3, 'k');
    } else {
      px(midX - 1, eyeY + 3, 'k');
      px(midX + 1, eyeY + 3, 'k');
    }
  }

  /* 专门绘制 V2 12 姿势（严格对照已验证预览页像素矩阵） */
  function buildV2FrameGrid(species, pose) {
    const helpers = makeExtraGridHelpers();
    const g = helpers.g;
    const px = helpers.px;
    const rect = helpers.rect;
    const m = getV2PoseMetrics(species, pose);
    const headY = m.headY;
    const isPenguin = species === 'penguin';
    const isCat = species === 'cat';
    const isDog = species === 'dog';
    const isPanda = species === 'redPanda';
    const pawCol = isPanda ? 's' : isDog ? 'b' : 'f';

    if (isPenguin) {
      if (pose === 'dangle1' || pose === 'dangle2') {
        const is2 = pose === 'dangle2';
        const topY = 5;
        rect(8, topY, 8, 1, 'f');
        rect(7, topY + 1, 10, 12, 'f');
        rect(9, topY + 1, 6, 1, 'l');
        rect(8, topY + 3, 8, 9, 'b');
        rect(5, topY + 3, 2, 3, 'f');
        px(4, topY + 2, 'f');
        rect(17, topY + 3, 2, 3, 'f');
        px(19, topY + 2, 'f');
        rect(8, topY + 13 + (is2 ? 1 : 0), 3, 2, 'm');
        rect(13, topY + 13 + (is2 ? 0 : 1), 3, 2, 'm');
        rect(9, topY + 3, 2, 3, 'e');
        px(9, topY + 3, 'h');
        rect(13, topY + 3, 2, 3, 'e');
        px(13, topY + 3, 'h');
        px(8, topY + 6, 'p');
        px(15, topY + 6, 'p');
        rect(11, topY + 5, 2, 2, 'm');
        return applyExtraOutline(g);
      }

      const isSquish = pose === 'purr1' || pose === 'purr2';
      const isPounce1 = pose === 'pounce1';
      const isPounce2 = pose === 'pounce2';
      const isNuzzle = pose === 'nuzzle1' || pose === 'nuzzle2';
      const isGroom = pose === 'groom1' || pose === 'groom2';
      const isWag = pose === 'wag1' || pose === 'wag2';
      const isHappy = isSquish || isNuzzle;
      const shiftX =
        pose === 'nuzzle1' || pose === 'wag1' ? -1 : pose === 'nuzzle2' || pose === 'wag2' ? 1 : 0;

      const topY = headY;
      const bodyH = isPounce1 ? 12 : isSquish ? 12 : 14;
      const bLeft = (isSquish ? 5 : 6) + shiftX;
      const bW = isSquish ? 14 : 12;

      rect(bLeft - 2, topY + bodyH - 4, 2, 2, 's');
      rect(bLeft + 2, topY, bW - 4, 1, 'f');
      rect(bLeft + 1, topY + 1, bW - 2, 2, 'f');
      rect(bLeft, topY + 3, bW, bodyH - 4, 'f');
      rect(bLeft + 1, topY + bodyH - 1, bW - 2, 1, 'f');
      rect(bLeft + 3, topY + 1, bW - 6, 1, 'l');

      const faceTop = topY + 3;
      rect(bLeft + 2, faceTop, 3, 2, 'b');
      rect(bLeft + bW - 5, faceTop, 3, 2, 'b');
      rect(bLeft + 1, faceTop + 1, bW - 2, bodyH - 5, 'b');
      rect(bLeft + 2, topY + bodyH - 2, bW - 4, 1, 'b');

      if (pose === 'purr1' || pose === 'purr2') {
        const dy = pose === 'purr2' ? -1 : 0;
        rect(bLeft + 1, topY + 8 + dy, 3, 2, 'f');
        rect(bLeft + bW - 4, topY + 8 - dy, 3, 2, 'f');
      } else if (isWag) {
        const leftUp = pose === 'wag1';
        rect(bLeft - 2, topY + (leftUp ? 4 : 7), 2, 3, 'f');
        rect(bLeft + bW, topY + (leftUp ? 7 : 4), 2, 3, 'f');
      } else if (isPounce2) {
        rect(bLeft - 2, topY + 5, 2, 3, 'f');
        px(bLeft - 3, topY + 5, 'f');
        rect(bLeft + bW, topY + 5, 2, 3, 'f');
        px(bLeft + bW + 2, topY + 5, 'f');
      } else if (isPounce1) {
        rect(bLeft - 2, topY + 7, 2, 3, 's');
        rect(bLeft + bW, topY + 7, 2, 3, 's');
      } else if (isGroom) {
        rect(bLeft - 1, topY + 7, 2, 4, 's');
        rect(bLeft + bW - 3, topY + 8, 3, 2, 'f');
      } else {
        rect(bLeft - 1, topY + 7, 2, 4, 's');
        rect(bLeft + bW - 1, topY + 7, 2, 4, 's');
      }

      const footY = Math.min(20, topY + bodyH);
      if (pose === 'wag1') {
        rect(bLeft + 1, footY, 3, 2, 'm');
        rect(bLeft + bW - 4, footY - 1, 3, 2, 'o');
      } else if (pose === 'wag2') {
        rect(bLeft + 2, footY - 1, 3, 2, 'o');
        rect(bLeft + bW - 4, footY, 3, 2, 'm');
      } else {
        rect(bLeft + 2, footY, 3, 1, 'm');
        rect(bLeft + bW - 5, footY, 3, 1, 'm');
      }

      const pEyeY = topY + 4;
      const pLx = bLeft + 2;
      const pRx = bLeft + bW - 4;
      if (pose === 'groom2') {
        rect(pLx, pEyeY + 1, 2, 1, 'e');
        rect(pRx, pEyeY + 1, 2, 1, 'e');
      } else if (isHappy) {
        px(pLx, pEyeY + 1, 'e');
        px(pLx + 1, pEyeY, 'e');
        px(pLx + 2, pEyeY + 1, 'e');
        px(pRx - 1, pEyeY + 1, 'e');
        px(pRx, pEyeY, 'e');
        px(pRx + 1, pEyeY + 1, 'e');
      } else {
        rect(pLx, pEyeY, 2, 2, 'e');
        px(pLx, pEyeY, 'h');
        rect(pRx, pEyeY, 2, 2, 'e');
        px(pRx, pEyeY, 'h');
      }

      px(bLeft + 1, pEyeY + 2, 'p');
      px(bLeft + 2, pEyeY + 2, 'p');
      px(bLeft + bW - 3, pEyeY + 2, 'p');
      px(bLeft + bW - 2, pEyeY + 2, 'p');
      if (pose === 'purr1' || pose === 'purr2' || isNuzzle) {
        px(bLeft + 3, pEyeY + 2, 'p');
        px(bLeft + bW - 4, pEyeY + 2, 'p');
      }

      const pMid = Math.floor(bLeft + bW / 2);
      if (pose === 'groom2') {
        rect(pMid - 1, pEyeY + 3, 2, 1, 'm');
      } else {
        rect(pMid - 1, pEyeY + 2, 2, 1, 'm');
        px(pMid, pEyeY + 3, 'o');
      }
      return applyExtraOutline(g);
    }

    if (pose === 'pounce1') {
      rect(5, 15, 11, 5, 'f');
      rect(7, 17, 7, 3, 'b');
      if (isPanda) {
        rect(1, 11, 5, 4, 'f');
        rect(2, 11, 1, 4, 'l');
      } else if (isDog) {
        rect(2, 12, 3, 3, 'f');
        px(3, 13, 'b');
      } else {
        px(4, 14, 'f');
        px(3, 13, 'f');
        px(2, 11, 'f');
        px(2, 10, 'b');
      }
      rect(6, 19, 3, 2, pawCol);
      rect(15, 19, 4, 2, pawCol);
      drawV2FourLegHead(species, px, rect, 6, 8, 14, 10, { eyeMode: 'intense' });
      return applyExtraOutline(g);
    }

    if (pose === 'pounce2') {
      rect(5, 13, 10, 6, 'f');
      rect(7, 14, 6, 4, 'b');
      if (isPanda) {
        rect(1, 13, 5, 4, 'f');
        rect(2, 13, 1, 4, 'l');
      } else if (isDog) {
        rect(2, 13, 3, 3, 'f');
        px(3, 14, 'b');
      } else {
        px(4, 15, 'f');
        px(3, 14, 'f');
        px(2, 13, 'b');
      }
      rect(4, 18, 3, 2, pawCol);
      rect(16, 14, 4, 2, pawCol);
      rect(14, 18, 3, 2, pawCol);
      drawV2FourLegHead(species, px, rect, 6, 4, 14, 10, {
        eyeMode: 'happy',
        mouthMode: 'smile',
      });
      return applyExtraOutline(g);
    }

    if (pose === 'dangle1' || pose === 'dangle2') {
      const is2 = pose === 'dangle2';
      if (isPanda) {
        rect(2, 15, 5, 4, 'f');
        rect(3, 15, 1, 4, 'l');
      } else if (isDog) {
        rect(4, 15, 3, 3, 'f');
        px(5, 16, 'b');
      } else {
        px(6, 17, 'f');
        px(5, 18, 'f');
        px(4, 19, 'b');
      }
      rect(7, 13, 10, 7, 'f');
      rect(9, 14, 6, 5, 'b');
      rect(5, 14 + (is2 ? 1 : 0), 2, 2, pawCol);
      rect(17, 14 + (is2 ? 0 : 1), 2, 2, pawCol);
      rect(8, 20 + (is2 ? 1 : 0), 2, 2, pawCol);
      rect(14, 20 + (is2 ? 0 : 1), 2, 2, pawCol);
      drawV2FourLegHead(species, px, rect, 5, 4, 14, 10, {
        earDroop: 1,
        eyeMode: 'wide',
        mouthMode: 'surprise',
      });
      return applyExtraOutline(g);
    }

    /* 四足 V2：groom / wag / purr / nuzzle */
    const isSquish = pose === 'purr1' || pose === 'purr2';
    const isGroom = pose === 'groom1' || pose === 'groom2';
    const isWag = pose === 'wag1' || pose === 'wag2';
    const isNuzzle = pose === 'nuzzle1' || pose === 'nuzzle2';
    const isHappy = isSquish || isNuzzle;

    let ty = 15 + (isHappy ? -1 : 0);
    let txOff = 0;
    if (isWag) {
      ty = pose === 'wag1' ? 13 : 16;
      txOff = pose === 'wag1' ? -1 : 1;
    } else if (pose === 'purr2') {
      ty = 14;
    }
    if (isCat) {
      px(6, ty + 3, 'f');
      px(5, ty + 3, 'f');
      px(4 + txOff, ty + 2, 'f');
      px(4 + txOff, ty + 1, 'f');
      px(3 + txOff, ty, 'f');
      px(4 + txOff, ty, 'b');
      px(3 + txOff, ty - 1, 'b');
    } else if (isDog) {
      rect(3 + txOff, ty, 3, 3, 'f');
      px(4 + txOff, ty + 1, 'b');
      px(6, ty + 2, 'f');
      px(5, ty + 3, 'f');
      px(3 + txOff, ty, 'l');
    } else {
      const pxo = Math.max(0, txOff);
      rect(1 + pxo, ty + 1, 6, 4, 'f');
      rect(2 + pxo, ty, 4, 2, 'f');
      rect(2 + pxo, ty + 1, 1, 4, 'l');
      rect(4 + pxo, ty + 1, 1, 4, 'l');
    }

    const hH = isSquish ? 9 : 10;
    const bodyY = headY + hH;
    const bH = isSquish ? 5 : 6;
    const bX = isSquish ? 6 : 7;
    const bW2 = isSquish ? 12 : 10;
    rect(bX, bodyY, bW2, bH, 'f');
    rect(bX + 2, bodyY + 1, bW2 - 4, bH - 2, 'b');

    const footY2 = Math.min(20, bodyY + bH);
    if (pose === 'purr1' || pose === 'purr2') {
      const p2 = pose === 'purr2';
      rect(7, footY2 - (p2 ? 1 : 0), 3, 2, pawCol);
      rect(14, footY2 - (p2 ? 0 : 1), 3, 2, pawCol);
      if (isPanda) {
        rect(4, bodyY + 1, 4, 3, 'f');
        px(5, bodyY + 2, 'l');
      }
    } else if (isNuzzle) {
      rect(9, bodyY + 1, 2, 2, pawCol);
      rect(13, bodyY + 1, 2, 2, pawCol);
      rect(8, footY2, 2, 1, pawCol);
      rect(14, footY2, 2, 1, pawCol);
    } else if (isGroom) {
      rect(8, footY2, 2, 1, pawCol);
      rect(14, footY2, 2, 1, pawCol);
      if (isCat) {
        rect(14, pose === 'groom1' ? bodyY - 2 : bodyY - 3, 2, 3, pawCol);
        if (pose === 'groom2') px(13, bodyY - 3, 'p');
      } else if (isDog) {
        rect(5, pose === 'groom1' ? bodyY - 3 : bodyY - 2, 2, 3, pawCol);
      } else {
        rect(8, bodyY - 2, 2, 2, pawCol);
        rect(14, bodyY - (pose === 'groom2' ? 3 : 2), 2, 2, pawCol);
      }
    } else {
      rect(8, footY2, 2, 1, pawCol);
      rect(14, footY2, 2, 1, pawCol);
    }

    const hShift = pose === 'nuzzle1' ? -1 : pose === 'nuzzle2' ? 1 : 0;
    const hX = (isSquish ? 4 : 5) + hShift;
    const hW = isSquish ? 16 : 14;
    let eyeMode = 'normal';
    if (pose === 'groom2') eyeMode = 'blink';
    else if (isHappy) eyeMode = 'happy';

    drawV2FourLegHead(species, px, rect, hX, headY, hW, hH, {
      earDroop: (pose === 'purr1' || pose === 'purr2') && isDog ? 1 : 0,
      earTilt: isWag || (isDog && isGroom) ? (pose === 'wag2' || pose === 'groom2' ? 1 : 0) : 0,
      eyeMode: eyeMode,
      blushWide: pose === 'purr1' || pose === 'purr2' || isNuzzle,
      mouthMode: isHappy ? 'smile' : 'normal',
    });
    return applyExtraOutline(g);
  }

  const V2_FRAMES = {};
  const V2_ANCHORS = {};
  SPECIES_IDS.forEach(function (sp) {
    const spFrames = {};
    const spAnchors = {};
    V2_POSES.forEach(function (pose) {
      spFrames[pose] = buildV2FrameGrid(sp, pose);
      spAnchors[pose] = getV2PoseMetrics(sp, pose);
    });
    V2_FRAMES[sp] = Object.freeze(spFrames);
    V2_ANCHORS[sp] = Object.freeze(spAnchors);
  });
  Object.freeze(V2_FRAMES);
  Object.freeze(V2_ANCHORS);

  function hasPoseFrame(species, pose) {
    const sp = PALETTES[species] ? species : 'cat';
    if (typeof pose !== 'string' || !pose) return false;
    return !!(
      (FRAMES[sp] && FRAMES[sp][pose]) ||
      (EXTRA_FRAMES[sp] && EXTRA_FRAMES[sp][pose]) ||
      (V2_FRAMES[sp] && V2_FRAMES[sp][pose])
    );
  }

  function getPoseFrame(species, pose) {
    const sp = PALETTES[species] ? species : 'cat';
    if (FRAMES[sp] && FRAMES[sp][pose]) return FRAMES[sp][pose];
    if (EXTRA_FRAMES[sp] && EXTRA_FRAMES[sp][pose]) return EXTRA_FRAMES[sp][pose];
    if (V2_FRAMES[sp] && V2_FRAMES[sp][pose]) return V2_FRAMES[sp][pose];
    return FRAMES[sp].stand;
  }

  function getPoseAnchor(species, pose) {
    const sp = PALETTES[species] ? species : 'cat';
    if (ANCHORS[sp] && ANCHORS[sp][pose]) return ANCHORS[sp][pose];
    if (EXTRA_ANCHORS[sp] && EXTRA_ANCHORS[sp][pose]) return EXTRA_ANCHORS[sp][pose];
    if (V2_ANCHORS[sp] && V2_ANCHORS[sp][pose]) return V2_ANCHORS[sp][pose];
    return ANCHORS[sp].stand;
  }

  /* Inline crisp pixel SVG string builder for #pet-picker-bar & #pet-settings-grid */
  function buildMiniPixelSvg(speciesId, className) {
    const sp = PALETTES[speciesId] ? speciesId : 'cat';
    const grid = MINI_HEADS[sp];
    const pal = PALETTES[sp];
    const rects = [];
    for (let y = 0; y < MINI_SIZE; y++) {
      const row = grid[y];
      for (let x = 0; x < MINI_SIZE; x++) {
        const ch = row[x];
        if (ch === '.') continue;
        rects.push('<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + pal[ch] + '"/>');
      }
    }
    const cls = className || 'pet-mini-svg';
    return (
      '<svg class="' + cls + '" viewBox="0 0 ' + MINI_SIZE + ' ' + MINI_SIZE +
      '" shape-rendering="crispEdges" aria-hidden="true" focusable="false">' +
      rects.join('') +
      '</svg>'
    );
  }

  /* ======================================================================
     PURE PIXEL STAGE STATE MACHINE (100% Node-testable with injected rng)
     ====================================================================== */
  function createPixelStageState(opts) {
    const o = opts || {};
    const width = typeof o.stageWidth === 'number' && o.stageWidth >= 80 ? o.stageWidth : 120;
    const minX = 14;
    const maxX = Math.max(minX + 12, width - 38);
    return {
      species: PALETTES[o.species] ? o.species : 'cat',
      mode: DESK_THEMES[o.mode] ? o.mode : 'focus',
      ambientAction: o.ambientAction || 'idle', // idle | focus | shortBreak | longBreak
      reducedMotion: Boolean(o.reducedMotion),
      stageWidth: width,
      minX: minX,
      maxX: maxX,
      x: Math.round((minX + maxX) * 0.45),
      y: PET_GROUND_Y,
      facing: 1, // 1 right, -1 left
      pose: 'stand',
      subState: 'walk', // walk | sit | nap | goto
      subTimer: 2.6,
      targetX: null,
      walkCycleIdx: 0,
      walkTimer: 0,
      blinkTimer: 2.8,
      isBlinking: false,
      time: 0,
      reaction: null, // { type, elapsed, duration, boost, treat, bitesDone }
      particles: [],
      modifiers: {
        tier: 0,
        accessories: [],
        aura: 'none',
        actionBoost: 1,
        levelIndex: 0,
      },
      microTimer: 5.2,
      microPose: null,
      microLeft: 0,
      focusHeartTimer: 18,
      focusBlinkTimer: 3.6,
      isFocusBlinking: false,
      focusStayTimer: 0,
      cue: null,
      cueSeq: 0,
    };
  }

  function resizePixelStage(state, stageWidth) {
    const w = Math.max(88, Math.min(180, Math.round(stageWidth || 120)));
    state.stageWidth = w;
    state.minX = 14;
    state.maxX = Math.max(state.minX + 12, w - 38);
    if (state.x < state.minX) state.x = state.minX;
    if (state.x > state.maxX) state.x = state.maxX;
    return state;
  }

  function normalizeStageLevelIndex(value) {
    if (typeof value !== 'number' || !isFinite(value)) return 0;
    return Math.max(0, Math.min(4, Math.floor(value)));
  }

  function getTreat(treatId) {
    if (typeof treatId !== 'string' || !treatId) {
      return null;
    }
    if (Object.prototype.hasOwnProperty.call(TREATS, treatId)) {
      return TREATS[treatId];
    }
    if (Object.prototype.hasOwnProperty.call(EXTRA_TREATS, treatId)) {
      return EXTRA_TREATS[treatId];
    }
    return null;
  }

  function resolveParticleColor(kind, colors, index, fallbackColor) {
    if (Array.isArray(colors) && colors.length > 0) {
      return colors[index % colors.length];
    }
    if (kind === 'confetti') {
      return ['#E25947', '#F6C453', '#6DC497', '#7BAEEB'][index % 4];
    }
    if (kind === 'crumb') {
      return fallbackColor || '#F2B863';
    }
    if (kind === 'zzz') {
      return '#8F7A6E';
    }
    if (kind === 'star') {
      return '#F6C453';
    }
    if (kind === 'note') {
      return '#D96B59';
    }
    return '#E86161';
  }

  function spawnParticles(state, x, y, kind, count, rng, colors) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const activeTreat =
      state.reaction && state.reaction.treat
        ? getTreat(state.reaction.treat.id)
        : null;
    const treat = activeTreat || TREATS[TREAT_BY_SPECIES[state.species]] || TREATS.driedFish;
    for (let i = 0; i < count; i++) {
      state.particles.push({
        x: x + (rand() - 0.5) * 12,
        y: y + (rand() - 0.5) * 4,
        vx: (rand() - 0.5) * 16,
        vy: kind === 'zzz' ? -7 : -14 - rand() * 12,
        life: kind === 'zzz' ? 1.3 : 0.75 + rand() * 0.35,
        kind: kind,
        color: resolveParticleColor(kind, colors, i, treat.crumbColor),
      });
    }
    if (state.particles.length > 28) {
      state.particles.splice(0, state.particles.length - 28);
    }
  }

  function spawnParticleBursts(state, specs, rng) {
    if (!state || state.reducedMotion) {
      return false;
    }
    const rand = typeof rng === 'function' ? rng : Math.random;
    const list = Array.isArray(specs) ? specs : [];
    let added = 0;
    for (let s = 0; s < list.length; s++) {
      const spec = list[s];
      if (!spec || typeof spec !== 'object') continue;
      const kind = typeof spec.kind === 'string' ? spec.kind : 'star';
      const rawCount = typeof spec.count === 'number' && isFinite(spec.count) ? spec.count : 0;
      const count = Math.max(0, Math.min(20, Math.floor(rawCount)));
      const colors = Array.isArray(spec.colors) && spec.colors.length > 0 ? spec.colors : null;
      const spreadX = typeof spec.spreadX === 'number' && isFinite(spec.spreadX) ? spec.spreadX : 26;
      const vxRange = typeof spec.vx === 'number' && isFinite(spec.vx) ? spec.vx : 24;
      const spreadY = typeof spec.spreadY === 'number' && isFinite(spec.spreadY) ? spec.spreadY : 6;
      const baseLife = typeof spec.life === 'number' && isFinite(spec.life) ? spec.life : 0.95;
      const xRatio =
        typeof spec.xRatio === 'number' && isFinite(spec.xRatio)
          ? Math.max(0, Math.min(1, spec.xRatio))
          : 0.5;
      const cx = state.stageWidth * xRatio;
      const cy = typeof spec.y === 'number' && isFinite(spec.y) ? spec.y : PET_GROUND_Y + 1;
      for (let i = 0; i < count; i++) {
        state.particles.push({
          x: cx + (rand() - 0.5) * spreadX,
          y: cy + (rand() - 0.5) * spreadY,
          vx: (rand() - 0.5) * vxRange,
          vy: -(12 + rand() * 18),
          life: baseLife + rand() * 0.55,
          kind: kind,
          color: resolveParticleColor(kind, colors, i, '#F6C453'),
        });
        added += 1;
      }
    }
    if (state.particles.length > 28) {
      state.particles.splice(0, state.particles.length - 28);
    }
    return added > 0;
  }

  function spawnSpecialFxBursts(state, fx, rand) {
    if (!fx) return;
    if (fx === 'doubleHeart') {
      spawnParticleBursts(
        state,
        [
          { kind: 'bigHeart', count: 4, colors: ['#E85A64', '#F48CA0'] },
          { kind: 'heart', count: 3, colors: ['#F2778A', '#E85A64'] },
        ],
        rand
      );
      return;
    }
    if (fx === 'signature') {
      spawnParticleBursts(
        state,
        [{ kind: 'star', count: 6, colors: ['#F6C453', '#FFF0B8'] }],
        rand
      );
      return;
    }
    if (fx === 'rainbowRain') {
      const rainbow = ['#E85A64', '#F6C453', '#6CB374', '#6CA6DC', '#D87BB8', '#F49BB8'];
      spawnParticleBursts(
        state,
        [
          { kind: 'star', count: 7, colors: rainbow, spreadX: state.stageWidth * 0.72, vx: 18 },
          { kind: 'bigHeart', count: 5, colors: rainbow, spreadX: state.stageWidth * 0.65, vx: 14 },
          { kind: 'confetti', count: 6, colors: rainbow, spreadX: state.stageWidth * 0.75, vx: 22 },
        ],
        rand
      );
      return;
    }
    if (fx === 'goldenFeast') {
      spawnParticleBursts(
        state,
        [
          {
            kind: 'star',
            count: 8,
            colors: ['#F6C453', '#FFE89A', '#E89B3C'],
            spreadX: state.stageWidth * 0.7,
            vx: 20,
          },
          {
            kind: 'confetti',
            count: 8,
            colors: ['#D94E3B', '#F6C453', '#6CB374', '#F49BB8'],
            spreadX: state.stageWidth * 0.7,
            vx: 24,
          },
        ],
        rand
      );
    }
  }

  function triggerPixelReaction(state, type, payload, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const p = payload && typeof payload === 'object' ? payload : {};
    const boost = Math.max(0.8, Math.min(2, state.modifiers.actionBoost || 1));
    const levelIndex = (function () {
      const raw = state.modifiers && typeof state.modifiers.levelIndex === 'number' ? state.modifiers.levelIndex : 0;
      if (!isFinite(raw)) return 0;
      return Math.max(0, Math.min(4, Math.floor(raw)));
    })();
    const combo =
      levelIndex >= 1 && typeof p.combo === 'number' && isFinite(p.combo) && p.combo >= 2
        ? Math.min(3, Math.floor(p.combo))
        : 1;
    let effectiveType = type;
    if (
      type === 'signature' &&
      levelIndex < 2 &&
      p.allowSignaturePreview !== true &&
      p.allowReactionPreview !== true
    ) {
      effectiveType = 'pet';
    }
    if (type === 'heartPose' && levelIndex < 3 && p.allowReactionPreview !== true) {
      effectiveType = 'pet';
    }
    if (type === 'parade' && levelIndex < 4 && p.allowReactionPreview !== true) {
      effectiveType = 'celebrate';
    }
    const defaultDurations = {
      greet: 900,
      pet: 1100,
      celebrate: 2200,
      eat: 1600,
      levelUp: 2800,
      signature: 1600,
      heartPose: 1350,
      parade: 2600,
    };
    const duration =
      typeof p.durationMs === 'number' && p.durationMs > 0
        ? p.durationMs / 1000
        : (defaultDurations[effectiveType] || 1100) / 1000;

    let treat = null;
    if (effectiveType === 'eat') {
      const requestedTreat = typeof p.treatId === 'string' ? getTreat(p.treatId) : null;
      const treatId = requestedTreat ? p.treatId : TREAT_BY_SPECIES[state.species];
      // Land treat 18-26px away so pet visibly scurries over and finishes within 1600ms!
      const goRight = state.x < (state.minX + state.maxX) * 0.52;
      const landX = Math.max(
        state.minX + 6,
        Math.min(state.maxX + 12, Math.round(state.x + (goRight ? 24 : -14)))
      );
      const startX = goRight ? Math.min(state.stageWidth - 8, landX + 16) : Math.max(6, landX - 16);
      const domFly = p.domFly === true;
      const handoffSec =
        typeof p.handoffMs === 'number' && isFinite(p.handoffMs) && p.handoffMs >= 0
          ? Math.min(1, p.handoffMs / 1000)
          : 0.26;
      const landY = DESK_TOP_Y - TREAT_HEIGHT + 1;
      treat = {
        id: treatId,
        startX: startX,
        x: domFly ? landX : startX,
        y: domFly ? landY : 6,
        landX: landX,
        landY: landY,
        flyDuration: domFly ? 0.01 : 0.32,
        landed: domFly,
        waitDomFly: domFly ? handoffSec : 0,
        bites: 4,
        biteTimer: 0,
        hoppedAfter: false,
      };
    }

    state.reaction = {
      type: effectiveType,
      elapsed: 0,
      duration: duration,
      boost: boost,
      treat: treat,
      levelIndex: levelIndex,
      tier: state.modifiers && typeof state.modifiers.tier === 'number' ? state.modifiers.tier : 0,
      combo: combo,
    };

    const particleCount = [2, 3, 4, 6][Math.min(3, Math.max(0, state.modifiers.tier || 0))];
    if (!state.reducedMotion) {
      if (effectiveType === 'pet') {
        if (combo >= 2) {
          spawnParticles(state, state.x + 12, PET_GROUND_Y + 4, 'bigHeart', particleCount + 1, rand);
        } else {
          spawnParticles(state, state.x + 12, PET_GROUND_Y + 4, 'heart', particleCount, rand);
        }
      } else if (effectiveType === 'greet') {
        spawnParticles(state, state.x + 12, PET_GROUND_Y + 4, 'heart', particleCount, rand);
      } else if (effectiveType === 'signature') {
        spawnParticles(state, state.x + 12, PET_GROUND_Y + 3, 'bigHeart', 3, rand);
        spawnParticles(state, state.x + 12, PET_GROUND_Y + 2, 'star', 4, rand);
      } else if (effectiveType === 'heartPose') {
        spawnParticles(state, state.x + 12, PET_GROUND_Y + 2, 'bigHeart', 3, rand);
      } else if (effectiveType === 'parade') {
        spawnParticles(state, state.x + 12, PET_GROUND_Y + 2, 'confetti', particleCount + 7, rand);
        if (levelIndex >= 3) {
          spawnParticles(state, state.x + 12, PET_GROUND_Y + 1, 'star', 4, rand);
        }
      } else if (effectiveType === 'celebrate' || effectiveType === 'levelUp') {
        spawnParticles(state, state.x + 12, PET_GROUND_Y + 2, 'confetti', particleCount + 4, rand);
        if (levelIndex >= 3) {
          spawnParticles(state, state.x + 12, PET_GROUND_Y + 1, 'star', 4, rand);
        }
      } else if (effectiveType === 'eat' && treat && treat.starBurstOnEat === true) {
        spawnParticles(
          state,
          state.x + 12,
          PET_GROUND_Y + 2,
          'star',
          4,
          rand,
          ['#F6C453', '#FFF0B8']
        );
      }
      if (typeof p.fx === 'string' && p.fx) {
        spawnSpecialFxBursts(state, p.fx, rand);
      }
      if (Array.isArray(p.particleBursts)) {
        spawnParticleBursts(state, p.particleBursts, rand);
      }
    }
    return state;
  }

  function commandWalkTo(state, logicalX) {
    if (state.reducedMotion || state.reaction || state.ambientAction === 'longBreak') return false;
    const clamped = Math.max(state.minX, Math.min(state.maxX, Math.round(logicalX - 12)));
    state.subState = 'goto';
    state.targetX = clamped;
    state.subTimer = 4;
    state.microPose = null;
    state.microLeft = 0;
    state.focusStayTimer = 0;
    return true;
  }

  function stepPixelStage(state, dtMs, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const dt = Math.min(0.05, Math.max(0, (dtMs || 0) / 1000));
    state.time += dt;

    /* Reduced-motion graceful static pose (still cute & expressive!) */
    if (state.reducedMotion) {
      state.y = PET_GROUND_Y;
      if (state.reaction) {
        state.reaction.elapsed += dt;
        if (state.reaction.type === 'eat') {
          state.pose = 'eat2';
          if (state.reaction.treat) {
            state.reaction.treat.landed = true;
            state.reaction.treat.x = state.x + (state.facing === 1 ? 18 : -4);
            state.reaction.treat.y = state.reaction.treat.landY;
          }
        } else if (state.reaction.type === 'signature') {
          state.pose = 'sig1';
        } else if (state.reaction.type === 'heartPose') {
          state.pose = 'heartPose';
        } else if (state.reaction.type === 'parade') {
          state.pose = 'parade2';
        } else if (state.reaction.type === 'celebrate' || state.reaction.type === 'levelUp') {
          state.pose = 'celebrate2';
        } else {
          state.pose = 'petHappy';
        }
        if (state.reaction.elapsed >= state.reaction.duration) {
          state.reaction = null;
        }
      } else if (state.ambientAction === 'longBreak') {
        state.pose = 'sleep1';
      } else if (state.ambientAction === 'focus') {
        state.pose = 'focus1';
      } else {
        state.pose = 'stand';
      }
      return state;
    }

    // Walk frame ticker (160ms per frame)
    state.walkTimer += dt;
    if (state.walkTimer >= 0.16) {
      state.walkTimer -= 0.16;
      state.walkCycleIdx = (state.walkCycleIdx + 1) % WALK_CYCLE.length;
    }

    // Randomized natural blink
    state.blinkTimer -= dt;
    if (state.blinkTimer <= 0) {
      state.isBlinking = !state.isBlinking;
      state.blinkTimer = state.isBlinking ? 0.14 : 2.3 + rand() * 3.0;
    }

    state.y = PET_GROUND_Y;
    const levelIndex = normalizeStageLevelIndex(
      state.modifiers && typeof state.modifiers.levelIndex === 'number'
        ? state.modifiers.levelIndex
        : 0
    );

    /* 1. Active Reaction Override */
    if (state.reaction) {
      const rx = state.reaction;
      rx.elapsed += dt;
      const hopLift = Math.round(2 + (rx.boost - 1) * 3);
      const rxLevel = normalizeStageLevelIndex(
        typeof rx.levelIndex === 'number' ? rx.levelIndex : levelIndex
      );

      if (rx.type === 'pet') {
        if (rx.elapsed < 0.16) {
          state.pose = 'petSquish';
        } else if (rx.elapsed < 0.48) {
          state.pose = 'petHappy';
          state.y = PET_GROUND_Y - hopLift;
        } else {
          state.pose = 'petHappy';
        }
      } else if (rx.type === 'signature') {
        const beat = Math.floor(rx.elapsed / 0.22) % 2;
        state.pose = beat === 0 ? 'sig1' : 'sig2';
        if (state.species === 'dog') {
          state.facing = Math.floor(rx.elapsed / 0.18) % 2 === 0 ? 1 : -1;
          state.y = PET_GROUND_Y - (beat === 0 ? 2 : 0);
        } else if (state.species === 'penguin') {
          state.x = Math.max(state.minX, Math.min(state.maxX, state.x + state.facing * 26 * dt));
          if (state.x <= state.minX) state.facing = 1;
          if (state.x >= state.maxX) state.facing = -1;
        } else if (state.species === 'redPanda') {
          state.y = PET_GROUND_Y - (beat === 0 ? 1 : 0);
        }
      } else if (rx.type === 'heartPose') {
        state.pose = 'heartPose';
        if (rx.elapsed < 0.25) state.y = PET_GROUND_Y - 2;
      } else if (rx.type === 'parade' || (rx.type === 'levelUp' && rxLevel >= 4)) {
        const beat = Math.floor(rx.elapsed / 0.22) % 2;
        state.pose = beat === 0 ? 'parade1' : 'parade2';
        state.y = beat === 0 ? PET_GROUND_Y - (hopLift + 2) : PET_GROUND_Y - 1;
        if (rand() < dt * 7) {
          spawnParticles(
            state,
            state.x + 12,
            PET_GROUND_Y + 2,
            rand() < 0.5 ? 'star' : 'heart',
            1,
            rand
          );
        }
      } else if (rx.type === 'celebrate' || rx.type === 'levelUp') {
        if (rxLevel >= 3) {
          const beat = Math.floor(rx.elapsed / 0.22) % 2;
          state.pose = beat === 0 ? 'celebrate1' : 'celebrate2';
          const doubleHop = Math.floor(rx.elapsed / 0.14) % 3 !== 2;
          state.y = beat === 0 || doubleHop ? PET_GROUND_Y - (hopLift + 2) : PET_GROUND_Y;
        } else {
          const beat = Math.floor(rx.elapsed / 0.24) % 2;
          state.pose = beat === 0 ? 'celebrate1' : 'celebrate2';
          state.y = beat === 0 ? PET_GROUND_Y - (hopLift + 2) : PET_GROUND_Y;
        }
      } else if (rx.type === 'greet') {
        state.pose = rx.elapsed < 0.35 ? 'celebrate2' : 'petHappy';
        if (rx.elapsed >= 0.1 && rx.elapsed < 0.35) state.y = PET_GROUND_Y - hopLift;
      } else if (rx.type === 'eat' && rx.treat) {
        const tr = rx.treat;
        if (tr.waitDomFly && tr.waitDomFly > 0) {
          tr.waitDomFly -= dt;
          state.facing = tr.landX >= state.x + 12 ? 1 : -1;
          state.pose = 'petHappy';
        } else if (!tr.landed) {
          const u = Math.min(1, rx.elapsed / tr.flyDuration);
          tr.x = tr.startX + (tr.landX - tr.startX) * u;
          tr.y = 6 + (tr.landY - 6) * u - Math.sin(u * Math.PI) * 14;
          state.facing = tr.landX >= state.x + 12 ? 1 : -1;
          state.pose = 'petHappy';
          if (u >= 1) {
            tr.x = tr.landX;
            tr.y = tr.landY;
            tr.landed = true;
          }
        } else {
          const stopX = tr.landX > state.x + 12 ? tr.landX - 18 : tr.landX - 2;
          const dist = stopX - state.x;
          if (Math.abs(dist) > 2 && tr.bites > 0) {
            state.facing = dist > 0 ? 1 : -1;
            state.x = Math.max(state.minX, Math.min(state.maxX, state.x + Math.sign(dist) * 58 * dt));
            state.pose = WALK_CYCLE[state.walkCycleIdx];
          } else if (tr.bites > 0) {
            tr.biteTimer += dt;
            state.pose = Math.floor(tr.biteTimer * 8) % 2 === 0 ? 'eat1' : 'eat2';
            if (tr.biteTimer >= 0.21) {
              tr.biteTimer = 0;
              tr.bites -= 1;
              spawnParticles(state, tr.x + 4, tr.y + 3, 'crumb', 2, rand);
              if (tr.bites === 0) {
                spawnParticles(state, state.x + 12, PET_GROUND_Y + 4, 'heart', 3, rand);
                state.cueSeq = (state.cueSeq || 0) + 1;
                state.cue = { seq: state.cueSeq, type: 'eatFinished', treatId: tr.id };
              }
            }
          } else {
            state.pose = 'petHappy';
            if (rxLevel >= 1 && tr.hoppedAfter !== true) {
              if (rx.elapsed >= rx.duration - 0.34 && rx.elapsed < rx.duration - 0.14) {
                state.y = PET_GROUND_Y - 3;
              }
              if (rx.elapsed >= rx.duration - 0.14) {
                tr.hoppedAfter = true;
              }
            }
          }
        }
      }

      if (rx.elapsed >= rx.duration) {
        state.reaction = null;
      }
    } else if (
      state.subState === 'goto' &&
      typeof state.targetX === 'number' &&
      state.ambientAction !== 'longBreak'
    ) {
      /* 2. Summon: 全模式消费 goto（idle 32px/s，focus/shortBreak 44px/s 轻快小跑） */
      const dg = state.targetX - state.x;
      const speed = state.ambientAction === 'idle' ? 32 : 44;
      if (Math.abs(dg) > 1.8) {
        state.facing = dg > 0 ? 1 : -1;
        state.x += Math.sign(dg) * speed * dt;
        state.pose = WALK_CYCLE[state.walkCycleIdx];
      } else {
        state.x = state.targetX;
        state.targetX = null;
        state.subState = 'sit';
        state.subTimer = 2.4;
        state.focusStayTimer = state.ambientAction === 'focus' ? 0.9 : 0;
        state.pose = 'petHappy';
        state.cueSeq = (state.cueSeq || 0) + 1;
        state.cue = { seq: state.cueSeq, type: 'arrive' };
        if (levelIndex >= 1) {
          state.y = PET_GROUND_Y - 2;
          spawnParticles(state, state.x + 12, PET_GROUND_Y + 3, 'note', 2, rand);
        }
      }
    } else if (state.ambientAction === 'focus') {
      /* 3. Focus Ambient: calmly walk to study spot + slow blink + Lv.3+ quiet heart cheer */
      if (state.focusStayTimer > 0) {
        state.focusStayTimer -= dt;
        state.pose = 'petHappy';
      } else {
        const studyX = Math.round(state.stageWidth * 0.36);
        const distF = studyX - state.x;
        if (Math.abs(distF) > 1.8) {
          state.facing = distF > 0 ? 1 : -1;
          state.x += Math.sign(distF) * 24 * dt;
          state.pose = WALK_CYCLE[state.walkCycleIdx];
        } else {
          state.x = studyX;
          state.facing = 1;
          if (levelIndex >= 3) {
            state.focusHeartTimer -= dt;
            if (state.focusHeartTimer <= 0) {
              state.microPose = 'heartPose';
              state.microLeft = 0.95;
              state.focusHeartTimer = 18 + rand() * 8;
              spawnParticles(state, state.x + 12, PET_GROUND_Y + 3, 'heart', 2, rand);
              if (levelIndex >= 4) {
                spawnParticles(state, state.x + 12, PET_GROUND_Y + 1, 'star', 1, rand);
              }
            }
          }
          if (state.microLeft > 0 && state.microPose === 'heartPose') {
            state.microLeft -= dt;
            state.pose = 'heartPose';
            if (state.microLeft <= 0) {
              state.microPose = null;
              state.microLeft = 0;
            }
          } else {
            state.focusBlinkTimer -= dt;
            if (state.focusBlinkTimer <= 0) {
              state.isFocusBlinking = !state.isFocusBlinking;
              state.focusBlinkTimer = state.isFocusBlinking ? 0.14 : 3.6 + rand() * 2.2;
            }
            if (state.isFocusBlinking) {
              state.pose = 'focusBlink';
            } else {
              state.pose = Math.floor(state.time * 1.4) % 2 === 0 ? 'focus1' : 'focus2';
            }
          }
        }
      }
    } else if (state.ambientAction === 'longBreak') {
      /* 4. Long Break Ambient: curled nap + gentle Zzz */
      state.pose = Math.floor(state.time * 1.2) % 2 === 0 ? 'sleep1' : 'sleep2';
      if (rand() < dt * 1.1) {
        spawnParticles(state, state.x + 14, PET_GROUND_Y + 8, 'zzz', 1, rand);
      }
    } else if (state.ambientAction === 'shortBreak') {
      /* 5. Short Break Ambient: stretch / yawn / curious peek (Lv.1+ adds stretch & yawn) */
      if (levelIndex < 1) {
        const cycle = state.time % 4.4;
        if (cycle < 2.4) {
          state.pose = state.isBlinking ? 'sitBlink' : 'sit';
        } else if (cycle < 3.4) {
          state.pose = Math.floor(cycle * 3) % 2 === 0 ? 'peekL' : 'peekR';
        } else {
          state.pose = 'petHappy';
          if (cycle > 3.65 && cycle < 3.95) state.y = PET_GROUND_Y - 2;
        }
      } else {
        const cycle = state.time % 6.4;
        if (cycle < 1.8) {
          state.pose = state.isBlinking ? 'sitBlink' : 'sit';
        } else if (cycle < 2.6) {
          state.pose = 'stretch1';
        } else if (cycle < 3.4) {
          state.pose = 'stretch2';
        } else if (cycle < 4.2) {
          state.pose = 'yawn';
        } else if (cycle < 5.2) {
          state.pose = Math.floor(cycle * 2) % 2 === 0 ? 'peekL' : 'peekR';
        } else {
          state.pose = 'petHappy';
          if (cycle > 5.4 && cycle < 5.7) state.y = PET_GROUND_Y - 2;
        }
      }
    } else {
      /* 6. Idle Ambient: stroll / sit / nap / micro-life (peek, stretch, yawn, heart) */
      if (state.microLeft > 0) {
        state.microLeft -= dt;
        if (state.microPose === 'stretch') {
          state.pose = state.microLeft > 0.75 ? 'stretch1' : 'stretch2';
        } else if (state.microPose === 'peek') {
          state.pose = state.microLeft > 0.6 ? 'peekL' : 'peekR';
        } else if (state.microPose) {
          state.pose = state.microPose;
        }
        if (state.microLeft <= 0) {
          state.microPose = null;
          state.microLeft = 0;
        }
      } else {
        state.subTimer -= dt;
        if (state.subTimer <= 0) {
          const roll = rand();
          if (state.subState === 'walk') {
            state.subState = roll < 0.78 ? 'sit' : 'nap';
            state.subTimer = state.subState === 'nap' ? 3.2 : 2.0 + rand() * 1.8;
            if (levelIndex >= 1 && state.subState === 'nap') {
              state.microPose = 'yawn';
              state.microLeft = 0.68;
            }
          } else {
            state.subState = 'walk';
            state.subTimer = 2.4 + rand() * 2.4;
            if (rand() < 0.48) state.facing *= -1;
          }
        }

        if (state.subState === 'walk') {
          state.x += state.facing * 15 * dt;
          if (state.x <= state.minX) {
            state.x = state.minX;
            state.facing = 1;
          } else if (state.x >= state.maxX) {
            state.x = state.maxX;
            state.facing = -1;
          }
          state.pose = WALK_CYCLE[state.walkCycleIdx];
        } else if (state.subState === 'nap') {
          state.pose = Math.floor(state.time * 1.2) % 2 === 0 ? 'sleep1' : 'sleep2';
          if (rand() < dt * 0.9) {
            spawnParticles(state, state.x + 14, PET_GROUND_Y + 8, 'zzz', 1, rand);
          }
        } else {
          state.microTimer -= dt;
          if (state.microTimer <= 0) {
            state.microTimer = 4.2 + rand() * 2.4;
            const pool = ['peek'];
            if (levelIndex >= 1) pool.push('stretch', 'yawn');
            if (levelIndex >= 3) pool.push('heartPose');
            const pick = pool[Math.floor(rand() * pool.length) % pool.length];
            state.microPose = pick;
            state.microLeft = pick === 'stretch' ? 1.5 : pick === 'peek' ? 1.2 : 0.9;
            if (pick === 'heartPose') {
              spawnParticles(state, state.x + 12, PET_GROUND_Y + 3, 'heart', 2, rand);
              if (levelIndex >= 4) {
                spawnParticles(state, state.x + 12, PET_GROUND_Y + 1, 'star', 1, rand);
              }
            }
          }
          if (levelIndex >= 1) {
            state.pose = state.isBlinking ? 'sitBlink' : 'sit';
          } else {
            state.pose = state.isBlinking ? 'sitBlink' : state.walkCycleIdx < 2 ? 'sit' : 'stand';
          }
        }
      }
    }

    // Step particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.kind === 'crumb') pt.vy += 85 * dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }

    return state;
  }

  return Object.freeze({
    SPRITE_SIZE: SPRITE_SIZE,
    MINI_SIZE: MINI_SIZE,
    TREAT_WIDTH: TREAT_WIDTH,
    TREAT_HEIGHT: TREAT_HEIGHT,
    STAGE_LOGICAL_HEIGHT: STAGE_LOGICAL_HEIGHT,
    DESK_TOP_Y: DESK_TOP_Y,
    PET_GROUND_Y: PET_GROUND_Y,
    SPECIES_IDS: SPECIES_IDS,
    POSES: POSES,
    EXTRA_POSES: EXTRA_POSES,
    V2_POSES: V2_POSES,
    V2_POSE_LABELS: V2_POSE_LABELS,
    FRAME_CACHE_LIMIT: FRAME_CACHE_LIMIT,
    WALK_CYCLE: WALK_CYCLE,
    TREAT_BY_SPECIES: TREAT_BY_SPECIES,
    PALETTES: PALETTES,
    TREATS: TREATS,
    EXTRA_TREATS: EXTRA_TREATS,
    getTreat: getTreat,
    CROWN_GRID: CROWN_GRID,
    SPECIES_SIGNATURE_META: SPECIES_SIGNATURE_META,
    DESK_THEMES: DESK_THEMES,
    FRAMES: FRAMES,
    ANCHORS: ANCHORS,
    EXTRA_FRAMES: EXTRA_FRAMES,
    EXTRA_ANCHORS: EXTRA_ANCHORS,
    V2_FRAMES: V2_FRAMES,
    V2_ANCHORS: V2_ANCHORS,
    MINI_HEADS: MINI_HEADS,
    getPoseMetrics: getPoseMetrics,
    getV2PoseMetrics: getV2PoseMetrics,
    buildPetFrameGrid: buildPetFrameGrid,
    buildExtraFrameGrid: buildExtraFrameGrid,
    buildV2FrameGrid: buildV2FrameGrid,
    hasPoseFrame: hasPoseFrame,
    getPoseFrame: getPoseFrame,
    getPoseAnchor: getPoseAnchor,
    buildMiniPixelSvg: buildMiniPixelSvg,
    createPixelStageState: createPixelStageState,
    resizePixelStage: resizePixelStage,
    spawnParticleBursts: spawnParticleBursts,
    triggerPixelReaction: triggerPixelReaction,
    commandWalkTo: commandWalkTo,
    stepPixelStage: stepPixelStage,
  });
});
