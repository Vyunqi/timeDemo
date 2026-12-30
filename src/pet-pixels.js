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


  /* ======================================================================
     动态昼夜 9 关键帧连续插值 + 8 秒天气 C2 smootherstep 平滑 Crossfade 引擎
     与 skyHorizon（晴雨观景台）116×36 像素场景 + 网页主窗 Web-A 动态书桌皮肤
     （纯函数、零 DOM、零外链、全 6 位 Hex 且 0 纯黑 #000000；两端共用零新增脚本）
     ====================================================================== */
  const WeatherEngine = (function () {
    'use strict';
      const CANVAS_WIDTH = 116;
      const CANVAS_HEIGHT = 36;
      const FOOT_ROW = 28;
      const MIN_CHANNEL = 0x1A; // 26: 严禁落入 #000000 纯黑

      const WEATHER_TYPES = Object.freeze(['clear', 'cloudy', 'rain', 'snow']);

      const WEATHER_META = Object.freeze({
        clear: Object.freeze({ id: 'clear', name: '晴朗微风', short: '晴朗', icon: 'sun', badge: '澄澈天光' }),
        cloudy: Object.freeze({ id: 'cloudy', name: '软云轻阴', short: '多云', icon: 'cloud', badge: '舒缓云层' }),
        rain: Object.freeze({ id: 'rain', name: '细雨绵绵', short: '细雨', icon: 'rain', badge: '檐下听雨' }),
        snow: Object.freeze({ id: 'snow', name: '安静飘雪', short: '轻雪', icon: 'snow', badge: '暖灯落雪' }),
      });

      /* 9 关键帧昼夜循环表（00:00 → 24:00 闭环连续） */
      const DAY_NIGHT_KEYFRAMES = Object.freeze([
        Object.freeze({
          minute: 0, phase: 'deepNight', label: '深夜星幕',
          lampFactor: 1.00, starFactor: 1.00, dayFactor: 0.00,
          colors: Object.freeze({
            outline: '#2A2F48',
            skyTop: '#212A48', skyMid: '#2D395E', skyLow: '#3F4E7A',
            cloudLit: '#5A6C96', cloudShade: '#3D4C73',
            hillFar: '#2E3B5E', hillNear: '#263250',
            woodHi: '#936C58', woodMid: '#725140', woodDark: '#51382C',
            deckTop: '#7B5946', deckHi: '#9A735B', deckFront: '#583D30', deckEdge: '#442F26',
            leaf: '#4E7D68', leafHi: '#6EA188', pot: '#9C624A',
            chimeGlass: '#8CA8CC', chimeRibbon: '#D97B6C',
            rainTint: '#94B2D8', snowTint: '#E6EFFA',
            lampHalo: '#F5C469', lampCore: '#FFF5C4',
            sunCore: '#FFE08A', sunHalo: '#F5B870', moonCore: '#FFF4C2', starBright: '#FFF8D6',
          }),
        }),
        Object.freeze({
          minute: 330, phase: 'dawn', label: '破晓微光',
          lampFactor: 0.66, starFactor: 0.42, dayFactor: 0.24,
          colors: Object.freeze({
            outline: '#3D3852',
            skyTop: '#3E4B7A', skyMid: '#706E9E', skyLow: '#C995A6',
            cloudLit: '#E5B8BD', cloudShade: '#8E7FA1',
            hillFar: '#54577C', hillNear: '#434769',
            woodHi: '#AD8068', woodMid: '#8A624F', woodDark: '#634538',
            deckTop: '#966D56', deckHi: '#B88B70', deckFront: '#6E4D3E', deckEdge: '#543A30',
            leaf: '#588C70', leafHi: '#7EB392', pot: '#B26E52',
            chimeGlass: '#B8C4DE', chimeRibbon: '#E68A7C',
            rainTint: '#AEBEDB', snowTint: '#F2F2FA',
            lampHalo: '#F7C972', lampCore: '#FFF6CA',
            sunCore: '#FFD482', sunHalo: '#F4A67C', moonCore: '#FFF2C6', starBright: '#FFF6DB',
          }),
        }),
        Object.freeze({
          minute: 405, phase: 'sunrise', label: '朝霞日出',
          lampFactor: 0.22, starFactor: 0.00, dayFactor: 0.58,
          colors: Object.freeze({
            outline: '#543A2F',
            skyTop: '#7EA5D4', skyMid: '#F0B69C', skyLow: '#FFE0A6',
            cloudLit: '#FFF2D6', cloudShade: '#E2A894',
            hillFar: '#9093B2', hillNear: '#747E99',
            woodHi: '#E5B88E', woodMid: '#C89069', woodDark: '#966547',
            deckTop: '#D49E76', deckHi: '#ECC19A', deckFront: '#B07B56', deckEdge: '#8D5E40',
            leaf: '#68A874', leafHi: '#93CF96', pot: '#CC7D58',
            chimeGlass: '#E4EDF7', chimeRibbon: '#E57A66',
            rainTint: '#C6D4E6', snowTint: '#FFFBF5',
            lampHalo: '#FAD78A', lampCore: '#FFF8D6',
            sunCore: '#FFE599', sunHalo: '#FFB878', moonCore: '#FFF4CC', starBright: '#FFF8DC',
          }),
        }),
        Object.freeze({
          minute: 510, phase: 'morning', label: '清透晨光',
          lampFactor: 0.00, starFactor: 0.00, dayFactor: 0.88,
          colors: Object.freeze({
            outline: '#5A392B',
            skyTop: '#8BC9F0', skyMid: '#BBE2FA', skyLow: '#F3F7E6',
            cloudLit: '#FFFDF8', cloudShade: '#D6E7F2',
            hillFar: '#8BB6C9', hillNear: '#72A39D',
            woodHi: '#F3D1AA', woodMid: '#DBA97F', woodDark: '#B37F58',
            deckTop: '#E6BD97', deckHi: '#F6DAB9', deckFront: '#C8966E', deckEdge: '#A97852',
            leaf: '#69B375', leafHi: '#97DB9C', pot: '#CF7E59',
            chimeGlass: '#EBF6FC', chimeRibbon: '#E27462',
            rainTint: '#B5D3E8', snowTint: '#FFFFFF',
            lampHalo: '#FDE7A8', lampCore: '#FFFBE0',
            sunCore: '#FFF2B2', sunHalo: '#FFE499', moonCore: '#FFF7D6', starBright: '#FFFBE6',
          }),
        }),
        Object.freeze({
          minute: 720, phase: 'noon', label: '晴朗正午',
          lampFactor: 0.00, starFactor: 0.00, dayFactor: 1.00,
          colors: Object.freeze({
            outline: '#5A392B',
            skyTop: '#72BCEB', skyMid: '#A8DCF8', skyLow: '#E5F7FF',
            cloudLit: '#FFFFFF', cloudShade: '#CCE3F2',
            hillFar: '#7EB4CC', hillNear: '#65A38C',
            woodHi: '#F7DAB7', woodMid: '#E3B68D', woodDark: '#BD8A63',
            deckTop: '#ECC59F', deckHi: '#FAE0C0', deckFront: '#CFA078', deckEdge: '#B2825B',
            leaf: '#62B370', leafHi: '#93DE99', pot: '#D17F5A',
            chimeGlass: '#F0FAFF', chimeRibbon: '#E06E5C',
            rainTint: '#ACCDE6', snowTint: '#FFFFFF',
            lampHalo: '#FDE8AE', lampCore: '#FFFCE6',
            sunCore: '#FFF6BF', sunHalo: '#FFE9A3', moonCore: '#FFF8DB', starBright: '#FFFCE8',
          }),
        }),
        Object.freeze({
          minute: 930, phase: 'afternoon', label: '午后暖阳',
          lampFactor: 0.05, starFactor: 0.00, dayFactor: 0.86,
          colors: Object.freeze({
            outline: '#5A392B',
            skyTop: '#88C2E8', skyMid: '#C5DFF0', skyLow: '#FCE8C5',
            cloudLit: '#FFF9EC', cloudShade: '#DECBB5',
            hillFar: '#8FADBD', hillNear: '#749C84',
            woodHi: '#F4CE9E', woodMid: '#DFAA7B', woodDark: '#B68056',
            deckTop: '#E6BA90', deckHi: '#F6D7B2', deckFront: '#C79268', deckEdge: '#A6734D',
            leaf: '#66AD6E', leafHi: '#96D496', pot: '#CE7B55',
            chimeGlass: '#F2F5F7', chimeRibbon: '#E2725E',
            rainTint: '#B6CCE0', snowTint: '#FFFDF8',
            lampHalo: '#FCE09B', lampCore: '#FFF9D6',
            sunCore: '#FFEB9E', sunHalo: '#FFD18A', moonCore: '#FFF5CF', starBright: '#FFF9DE',
          }),
        }),
        Object.freeze({
          minute: 1095, phase: 'sunset', label: '橘红晚霞',
          lampFactor: 0.48, starFactor: 0.12, dayFactor: 0.46,
          colors: Object.freeze({
            outline: '#4D3434',
            skyTop: '#8A73A6', skyMid: '#E69482', skyLow: '#FFD291',
            cloudLit: '#FFE8BA', cloudShade: '#CD827B',
            hillFar: '#8B6A82', hillNear: '#6D546B',
            woodHi: '#E2A87E', woodMid: '#C07F5B', woodDark: '#8F5A40',
            deckTop: '#CE926C', deckHi: '#E6B28C', deckFront: '#A66C4D', deckEdge: '#835139',
            leaf: '#629A6E', leafHi: '#8BC08E', pot: '#C47152',
            chimeGlass: '#E6D6DE', chimeRibbon: '#E87664',
            rainTint: '#C4B0C9', snowTint: '#FFF5EB',
            lampHalo: '#FABF6B', lampCore: '#FFF3BD',
            sunCore: '#FFD47A', sunHalo: '#FA9C6B', moonCore: '#FFF0C2', starBright: '#FFF6D6',
          }),
        }),
        Object.freeze({
          minute: 1185, phase: 'dusk', label: '暮蓝入夜',
          lampFactor: 0.85, starFactor: 0.62, dayFactor: 0.18,
          colors: Object.freeze({
            outline: '#36344E',
            skyTop: '#3C4678', skyMid: '#6A6596', skyLow: '#B88296',
            cloudLit: '#B893A8', cloudShade: '#6A6185',
            hillFar: '#494D73', hillNear: '#3A3F61',
            woodHi: '#A67963', woodMid: '#825B4A', woodDark: '#5C3F33',
            deckTop: '#8E6753', deckHi: '#AE836B', deckFront: '#67483B', deckEdge: '#4F372E',
            leaf: '#52856C', leafHi: '#74AA8C', pot: '#AB674E',
            chimeGlass: '#A8B5D4', chimeRibbon: '#DF7D6F',
            rainTint: '#A0B2D4', snowTint: '#ECEEF8',
            lampHalo: '#F6C268', lampCore: '#FFF4C2',
            sunCore: '#FFCA78', sunHalo: '#E69170', moonCore: '#FFF3C4', starBright: '#FFF7D8',
          }),
        }),
        Object.freeze({
          minute: 1290, phase: 'starryNight', label: '星空夜色',
          lampFactor: 1.00, starFactor: 0.95, dayFactor: 0.04,
          colors: Object.freeze({
            outline: '#2C324C',
            skyTop: '#253052', skyMid: '#33426B', skyLow: '#475888',
            cloudLit: '#6275A1', cloudShade: '#43537D',
            hillFar: '#334166', hillNear: '#2A3757',
            woodHi: '#956E59', woodMid: '#745342', woodDark: '#533A2E',
            deckTop: '#7E5C49', deckHi: '#9D765E', deckFront: '#5B4033', deckEdge: '#463128',
            leaf: '#4F806A', leafHi: '#70A38A', pot: '#9F644C',
            chimeGlass: '#90ACD0', chimeRibbon: '#DA7C6E',
            rainTint: '#97B5DB', snowTint: '#E9F1FB',
            lampHalo: '#F5C469', lampCore: '#FFF5C4',
            sunCore: '#FFDC85', sunHalo: '#F0B072', moonCore: '#FFF4C2', starBright: '#FFF8D6',
          }),
        }),
      ]);

      /* 5 块 100% 静态阶梯 hitRects（外围四角透明穿透，绝不因天气/时间抖动 SetWindowRgn） */
      const SKY_HORIZON_RECTS = Object.freeze([
        Object.freeze({ x: 22, y: 2, w: 72, h: 4 }),
        Object.freeze({ x: 12, y: 6, w: 92, h: 5 }),
        Object.freeze({ x: 5, y: 11, w: 106, h: 17 }),
        Object.freeze({ x: 2, y: 28, w: 112, h: 6 }),
        Object.freeze({ x: 6, y: 34, w: 104, h: 2 }),
      ]);

      /* 3 个可交互场景物件（100% 落在 R2 hitRects 内，复用既有冻结 PROP_ANIM_KINDS） */
      const SKY_HORIZON_PROPS = Object.freeze([
        Object.freeze({
          id: 'weatherChime',
          name: '晴雨风铃',
          x: 8, y: 11, width: 12, height: 16,
          standX: 20, facing: -1,
          poses: Object.freeze(['peekL', 'petHappy']),
          emote: 'note',
          lines: Object.freeze(['叮铃铃~拨动晴雨风铃，听风声和云朵唱歌~']),
          durationSec: 2.6,
          propAnimKind: 'lanternSway',
          allowedModes: Object.freeze(['idle', 'shortBreak']),
          cooldownSec: 16,
          weight: 1,
          clickable: true,
        }),
        Object.freeze({
          id: 'skyLantern',
          name: '暖光气象灯',
          x: 62, y: 12, width: 22, height: 15,
          standX: 46, facing: 1,
          poses: Object.freeze(['sit', 'peekR']),
          emote: 'star',
          lines: Object.freeze(['靠在观景木栏边看天色流转，暖灯亮得好温柔~']),
          durationSec: 2.8,
          propAnimKind: 'starTwinkle',
          allowedModes: Object.freeze(['idle', 'shortBreak']),
          cooldownSec: 16,
          weight: 1,
          clickable: true,
        }),
        Object.freeze({
          id: 'rainSaucerPlant',
          name: '檐下雨露盆栽',
          x: 94, y: 13, width: 14, height: 15,
          standX: 72, facing: 1,
          poses: Object.freeze(['peekR', 'petHappy']),
          emote: 'heart',
          lines: Object.freeze(['轻轻碰了碰檐下小盆栽，接住一颗亮晶晶的小露珠~']),
          durationSec: 2.5,
          propAnimKind: 'plantWiggle',
          allowedModes: Object.freeze(['idle', 'shortBreak']),
          cooldownSec: 16,
          weight: 1,
          clickable: true,
        }),
      ]);

      /* 12 颗固定手工星点（全部位于天空开阔区 interior 内） */
      const STAR_POINTS = Object.freeze([
        [27, 4], [38, 5], [52, 4], [66, 5], [80, 4], [89, 5],
        [19, 8], [32, 9], [46, 8], [62, 10], [76, 8], [94, 9],
      ]);

      /* 5 组云朵原型（随 cloudCover 从 0 → 1 逐层渐显，无瞬切） */
      const CLOUD_BANKS = Object.freeze([
        { y: 7, baseX: 20, w: 12, h: 3, threshold: 0.04, speed: 1.0 },
        { y: 11, baseX: 64, w: 14, h: 3, threshold: 0.16, speed: 0.8 },
        { y: 5, baseX: 44, w: 15, h: 3, threshold: 0.34, speed: 1.15 },
        { y: 9, baseX: 82, w: 13, h: 3, threshold: 0.54, speed: 0.92 },
        { y: 13, baseX: 30, w: 16, h: 3, threshold: 0.72, speed: 0.72 },
      ]);

      /* ---------- 纯数学与颜色辅助（零纯黑、严格 6 位 Hex） ---------- */
      function clamp(v, lo, hi) {
        return v < lo ? lo : v > hi ? hi : v;
      }

      function lerp(a, b, t) {
        return a + (b - a) * t;
      }

      function smootherstep(t) {
        const x = clamp(t, 0, 1);
        return x * x * x * (x * (x * 6 - 15) + 10);
      }

      function hexToRgb(hex) {
        const n = parseInt(hex.slice(1), 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      }

      function rgbToHex(r, g, b) {
        const cr = clamp(Math.round(r), MIN_CHANNEL, 255);
        const cg = clamp(Math.round(g), MIN_CHANNEL, 255);
        const cb = clamp(Math.round(b), MIN_CHANNEL, 255);
        return (
          '#' +
          ((1 << 24) | (cr << 16) | (cg << 8) | cb)
            .toString(16)
            .slice(1)
            .toUpperCase()
        );
      }

      function mixHex(hexA, hexB, t) {
        const k = clamp(t, 0, 1);
        if (k <= 0.001) return hexA.toUpperCase();
        if (k >= 0.999) return hexB.toUpperCase();
        const a = hexToRgb(hexA);
        const b = hexToRgb(hexB);
        return rgbToHex(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k));
      }

      function desaturateAndShadeHex(hex, desat, darken, coolShift) {
        const rgb = hexToRgb(hex);
        const lum = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
        let r = lerp(rgb[0], lum, clamp(desat, 0, 1));
        let g = lerp(rgb[1], lum, clamp(desat, 0, 1));
        let b = lerp(rgb[2], lum, clamp(desat, 0, 1));
        const scale = 1 - clamp(darken, 0, 0.45);
        r *= scale;
        g *= scale;
        b *= scale;
        if (coolShift > 0) {
          // 柔和雾蓝灰倾向（低饱和奶油冷调）
          r = lerp(r, 118, coolShift * 0.24);
          g = lerp(g, 136, coolShift * 0.26);
          b = lerp(b, 166, coolShift * 0.34);
        }
        return rgbToHex(r, g, b);
      }

      function normalizeMinutes(minutesOfDay) {
        if (!Number.isFinite(minutesOfDay)) return 510; // 默认 08:30 晨光
        const m = minutesOfDay % 1440;
        return m < 0 ? m + 1440 : m;
      }

      /* ---------- 1. 9 关键帧连续昼夜采样纯函数 ---------- */
      function sampleDayNightPalette(minutesOfDay) {
        const m = normalizeMinutes(minutesOfDay);
        const frames = DAY_NIGHT_KEYFRAMES;
        let idxA = frames.length - 1;
        let idxB = 0;
        let span = 1440 - frames[idxA].minute;
        let local = m - frames[idxA].minute;

        for (let i = 0; i < frames.length; i++) {
          const cur = frames[i];
          const next = i + 1 < frames.length ? frames[i + 1] : null;
          const nextMin = next ? next.minute : 1440;
          if (m >= cur.minute && m < nextMin) {
            idxA = i;
            idxB = next ? i + 1 : 0;
            span = nextMin - cur.minute;
            local = m - cur.minute;
            break;
          }
        }

        const t = span > 0 ? clamp(local / span, 0, 1) : 0;
        const kfA = frames[idxA];
        const kfB = frames[idxB];
        const colors = {};
        const keys = Object.keys(kfA.colors);
        for (let i = 0; i < keys.length; i++) {
          const key = keys[i];
          colors[key] = mixHex(kfA.colors[key], kfB.colors[key], t);
        }

        // 太阳连续轨迹（05:45 升起 → 18:45 西沉）
        let sunVisible = false;
        let sunX = 56;
        let sunY = 20;
        let sunAlpha = 0;
        if (m >= 345 && m <= 1125) {
          const u = (m - 345) / (1125 - 345);
          sunX = Math.round(24 + 64 * u);
          sunY = Math.round(19 - 13 * Math.sin(Math.PI * u));
          const fadeIn = clamp((m - 345) / 55, 0, 1);
          const fadeOut = clamp((1125 - m) / 55, 0, 1);
          sunAlpha = Math.min(fadeIn, fadeOut);
          sunVisible = sunAlpha > 0.02;
        }

        // 弯月连续轨迹（18:50 升起 → 跨午夜 → 06:10 落下）
        const mMoon = (m - 1130 + 1440) % 1440;
        let moonVisible = false;
        let moonX = 56;
        let moonY = 17;
        let moonAlpha = 0;
        if (mMoon <= 680) {
          const u = mMoon / 680;
          moonX = Math.round(26 + 60 * u);
          moonY = Math.round(17 - 11 * Math.sin(Math.PI * u));
          const fadeIn = clamp(mMoon / 55, 0, 1);
          const fadeOut = clamp((680 - mMoon) / 55, 0, 1);
          moonAlpha = Math.min(fadeIn, fadeOut);
          moonVisible = moonAlpha > 0.02;
        }

        const activeKf = t < 0.5 ? kfA : kfB;

        return {
          minutes: m,
          phase: activeKf.phase,
          phaseLabel: activeKf.label,
          dayFactor: lerp(kfA.dayFactor, kfB.dayFactor, t),
          lampFactor: lerp(kfA.lampFactor, kfB.lampFactor, t),
          starFactor: lerp(kfA.starFactor, kfB.starFactor, t),
          sun: { visible: sunVisible, x: sunX, y: sunY, alpha: sunAlpha },
          moon: { visible: moonVisible, x: moonX, y: moonY, alpha: moonAlpha },
          colors: colors,
        };
      }

      /* ---------- 2. 6–10 秒连续权重天气 Crossfade 状态机 ---------- */
      function makeWeights(targetId) {
        const id = WEATHER_TYPES.indexOf(targetId) !== -1 ? targetId : 'clear';
        return {
          clear: id === 'clear' ? 1 : 0,
          cloudy: id === 'cloudy' ? 1 : 0,
          rain: id === 'rain' ? 1 : 0,
          snow: id === 'snow' ? 1 : 0,
        };
      }

      function normalizeWeights(w) {
        const c = Math.max(0, Number(w && w.clear) || 0);
        const cl = Math.max(0, Number(w && w.cloudy) || 0);
        const r = Math.max(0, Number(w && w.rain) || 0);
        const s = Math.max(0, Number(w && w.snow) || 0);
        const sum = c + cl + r + s;
        if (sum <= 0.0001) return { clear: 1, cloudy: 0, rain: 0, snow: 0 };
        return { clear: c / sum, cloudy: cl / sum, rain: r / sum, snow: s / sum };
      }

      function createWeatherState(initialTarget, options) {
        const target = WEATHER_TYPES.indexOf(initialTarget) !== -1 ? initialTarget : 'clear';
        const opts = options && typeof options === 'object' ? options : {};
        const durationSec = clamp(Number(opts.durationSec) || 8, 6, 12);
        const autoIntervalSec = Math.max(8, Number(opts.autoIntervalSec) || 720);
        const w = makeWeights(target);
        return {
          target: target,
          fromWeights: Object.assign({}, w),
          toWeights: Object.assign({}, w),
          weights: Object.assign({}, w),
          elapsedSec: durationSec,
          durationSec: durationSec,
          transitioning: false,
          autoEnabled: opts.autoEnabled !== false,
          autoIntervalSec: autoIntervalSec,
          autoCountdownSec: autoIntervalSec,
          particleTime: 0,
        };
      }

      function setTargetWeather(state, nextTarget, durationSec) {
        const target = WEATHER_TYPES.indexOf(nextTarget) !== -1 ? nextTarget : 'clear';
        const dur = clamp(Number(durationSec) || state.durationSec || 8, 6, 12);
        const snap = normalizeWeights(state.weights);
        const dest = makeWeights(target);
        const alreadyThere =
          Math.abs(snap.clear - dest.clear) < 0.001 &&
          Math.abs(snap.cloudy - dest.cloudy) < 0.001 &&
          Math.abs(snap.rain - dest.rain) < 0.001 &&
          Math.abs(snap.snow - dest.snow) < 0.001;
        return Object.assign({}, state, {
          target: target,
          fromWeights: snap,
          toWeights: dest,
          weights: snap,
          elapsedSec: alreadyThere ? dur : 0,
          durationSec: dur,
          transitioning: !alreadyThere,
          autoCountdownSec: state.autoIntervalSec,
        });
      }

      function pickNextAutoWeather(currentTarget) {
        const idx = WEATHER_TYPES.indexOf(currentTarget);
        return WEATHER_TYPES[(idx + 1) % WEATHER_TYPES.length];
      }

      function stepWeatherState(state, dtSec, options) {
        const dt = clamp(Number(dtSec) || 0, 0, 0.25);
        const reduced = Boolean(options && options.reducedMotion);
        let next = Object.assign({}, state, {
          particleTime: reduced ? state.particleTime : state.particleTime + dt,
        });

        if (next.transitioning) {
          const elapsed = Math.min(next.durationSec, next.elapsedSec + dt);
          const u = next.durationSec > 0 ? smootherstep(elapsed / next.durationSec) : 1;
          const w = normalizeWeights({
            clear: lerp(next.fromWeights.clear, next.toWeights.clear, u),
            cloudy: lerp(next.fromWeights.cloudy, next.toWeights.cloudy, u),
            rain: lerp(next.fromWeights.rain, next.toWeights.rain, u),
            snow: lerp(next.fromWeights.snow, next.toWeights.snow, u),
          });
          next.elapsedSec = elapsed;
          next.weights = w;
          if (elapsed >= next.durationSec) {
            next.transitioning = false;
            next.weights = Object.assign({}, next.toWeights);
            next.fromWeights = Object.assign({}, next.toWeights);
          }
        } else if (next.autoEnabled) {
          next.autoCountdownSec = next.autoCountdownSec - dt;
          if (next.autoCountdownSec <= 0) {
            next = setTargetWeather(next, pickNextAutoWeather(next.target), next.durationSec);
          }
        }
        return next;
      }

      /* 结合昼夜与天气权重计算最终连贯环境色板与观测量 */
      function computeDynamicEnvironment(minutesOfDay, weightsInput) {
        const dn = sampleDayNightPalette(minutesOfDay);
        const w = normalizeWeights(weightsInput);

        const cloudCover = clamp(0.14 * w.clear + 0.72 * w.cloudy + 0.94 * w.rain + 0.84 * w.snow, 0, 1);
        const skyDesat = clamp(0.00 * w.clear + 0.24 * w.cloudy + 0.44 * w.rain + 0.30 * w.snow, 0, 1);
        const skyDarken = clamp(0.00 * w.clear + 0.08 * w.cloudy + 0.20 * w.rain + 0.06 * w.snow, 0, 1);
        const skyCool = clamp(0.00 * w.clear + 0.14 * w.cloudy + 0.28 * w.rain + 0.32 * w.snow, 0, 1);
        const windSpeed = 0.65 * w.clear + 1.35 * w.cloudy + 2.40 * w.rain + 1.05 * w.snow;
        const wetSheen = clamp(w.rain * 0.90 + w.cloudy * 0.06, 0, 1);
        const frostCover = clamp(w.snow, 0, 1);

        // 雨雪与多云也会让温暖小夜灯自动柔和增亮，营造陪伴治愈氛围
        const weatherLampBoost = (w.rain * 0.62 + w.snow * 0.52 + w.cloudy * 0.20) * (1 - dn.lampFactor);
        const lampGlow = clamp(dn.lampFactor + weatherLampBoost, 0, 1);

        const c = dn.colors;
        const skyTop = desaturateAndShadeHex(c.skyTop, skyDesat, skyDarken, skyCool);
        const skyMid = desaturateAndShadeHex(c.skyMid, skyDesat * 0.92, skyDarken * 0.85, skyCool);
        const skyLow = desaturateAndShadeHex(c.skyLow, skyDesat * 0.88, skyDarken * 0.75, skyCool * 0.85);
        const cloudLit = desaturateAndShadeHex(c.cloudLit, skyDesat * 0.65, skyDarken * 0.72, skyCool * 0.6);
        const cloudShade = desaturateAndShadeHex(c.cloudShade, skyDesat * 0.72, skyDarken * 0.82, skyCool * 0.75);
        const hillFar = desaturateAndShadeHex(c.hillFar, skyDesat * 0.7, skyDarken * 0.6, skyCool * 0.7);
        const hillNear = desaturateAndShadeHex(c.hillNear, skyDesat * 0.65, skyDarken * 0.5, skyCool * 0.6);

        const deckBase = desaturateAndShadeHex(c.deckTop, skyDesat * 0.35, skyDarken * 0.45, skyCool * 0.25);
        const deckHiBase = desaturateAndShadeHex(c.deckHi, skyDesat * 0.35, skyDarken * 0.4, skyCool * 0.25);
        const deckTop = mixHex(deckBase, c.rainTint, wetSheen * 0.16);
        const deckHi = mixHex(mixHex(deckHiBase, c.rainTint, wetSheen * 0.26), c.snowTint, frostCover * 0.32);

        const colors = {
          outline: c.outline,
          skyTop: skyTop,
          skyMid: skyMid,
          skyLow: skyLow,
          cloudLit: cloudLit,
          cloudShade: cloudShade,
          hillFar: mixHex(hillFar, c.snowTint, frostCover * 0.24),
          hillNear: mixHex(hillNear, c.snowTint, frostCover * 0.18),
          woodHi: desaturateAndShadeHex(c.woodHi, skyDesat * 0.25, skyDarken * 0.35, skyCool * 0.18),
          woodMid: desaturateAndShadeHex(c.woodMid, skyDesat * 0.25, skyDarken * 0.35, skyCool * 0.18),
          woodDark: desaturateAndShadeHex(c.woodDark, skyDesat * 0.22, skyDarken * 0.3, skyCool * 0.15),
          deckTop: deckTop,
          deckHi: deckHi,
          deckFront: desaturateAndShadeHex(c.deckFront, skyDesat * 0.28, skyDarken * 0.38, skyCool * 0.2),
          deckEdge: desaturateAndShadeHex(c.deckEdge, skyDesat * 0.25, skyDarken * 0.35, skyCool * 0.15),
          leaf: desaturateAndShadeHex(c.leaf, skyDesat * 0.25, skyDarken * 0.3, skyCool * 0.2),
          leafHi: mixHex(desaturateAndShadeHex(c.leafHi, skyDesat * 0.2, skyDarken * 0.25, skyCool * 0.15), c.snowTint, frostCover * 0.25),
          pot: desaturateAndShadeHex(c.pot, skyDesat * 0.22, skyDarken * 0.3, skyCool * 0.1),
          chimeGlass: mixHex(c.chimeGlass, c.lampCore, lampGlow * 0.22),
          chimeRibbon: c.chimeRibbon,
          rainTint: c.rainTint,
          snowTint: c.snowTint,
          lampHalo: c.lampHalo,
          lampCore: c.lampCore,
          sunCore: c.sunCore,
          sunHalo: c.sunHalo,
          moonCore: c.moonCore,
          starBright: c.starBright,
        };

        return {
          minutes: dn.minutes,
          phase: dn.phase,
          phaseLabel: dn.phaseLabel,
          dayFactor: dn.dayFactor,
          lampGlow: lampGlow,
          starVis: clamp(dn.starFactor * (1 - cloudCover * 0.86), 0, 1),
          sun: {
            visible: dn.sun.visible && (1 - cloudCover * 0.88) > 0.08,
            x: dn.sun.x,
            y: dn.sun.y,
            alpha: dn.sun.alpha * clamp(1 - cloudCover * 0.88, 0, 1),
          },
          moon: {
            visible: dn.moon.visible && (1 - cloudCover * 0.80) > 0.08,
            x: dn.moon.x,
            y: dn.moon.y,
            alpha: dn.moon.alpha * clamp(1 - cloudCover * 0.80, 0, 1),
          },
          weights: w,
          cloudCover: cloudCover,
          windSpeed: windSpeed,
          rainAmount: w.rain,
          snowAmount: w.snow,
          wetSheen: wetSheen,
          frostCover: frostCover,
          colors: colors,
        };
      }

      /* ---------- 3. 116×36 「晴雨观景台」零越界像素绘制 ---------- */
      function pointInRects(x, y, rects) {
        for (let i = 0; i < rects.length; i++) {
          const r = rects[i];
          if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return true;
        }
        return false;
      }

      function px(ctx, x, y, w, h, color) {
        const ix = Math.round(x);
        const iy = Math.round(y);
        const iw = Math.round(w);
        const ih = Math.round(h);
        if (iw <= 0 || ih <= 0) return;
        ctx.fillStyle = color;
        ctx.fillRect(ix, iy, iw, ih);
      }

      /* 安全裁剪像素：任何动态云/星/雨/雪绝不越出 skyInterior 或 hitRects */
      function getSkyRowSpan(y) {
        if (y >= 3 && y <= 5) return { minX: 23, maxX: 92 };
        if (y >= 6 && y <= 10) return { minX: 13, maxX: 102 };
        if (y >= 11 && y <= 24) return { minX: 9, maxX: 106 };
        return null;
      }

      function clipSkyPx(ctx, x, y, w, h, color) {
        const ix = Math.round(x);
        const iy = Math.round(y);
        const iw = Math.round(w);
        const ih = Math.round(h);
        if (iw <= 0 || ih <= 0) return;
        ctx.fillStyle = color;
        for (let row = iy; row < iy + ih; row++) {
          const span = getSkyRowSpan(row);
          if (!span) continue;
          const x0 = Math.max(ix, span.minX);
          const x1 = Math.min(ix + iw - 1, span.maxX);
          if (x1 >= x0) {
            ctx.fillRect(x0, row, x1 - x0 + 1, 1);
          }
        }
      }

      function skyColorAtRow(env, y) {
        const c = env.colors;
        if (y <= 3) return c.skyTop;
        if (y <= 13) return mixHex(c.skyTop, c.skyMid, (y - 3) / 10);
        if (y <= 24) return mixHex(c.skyMid, c.skyLow, (y - 13) / 11);
        return c.skyLow;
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
        return Math.floor(a.elapsed * 4) % 2;
      }

      function drawSkyHorizonBackdrop(ctx, state) {
        const reduced = Boolean(state && state.reducedMotion);
        const minutes = state && Number.isFinite(state.minutesOfDay) ? state.minutesOfDay : 510;
        const weights = (state && state.weatherWeights) || { clear: 1, cloudy: 0, rain: 0, snow: 0 };
        const animTime = reduced ? 0 : (state && Number.isFinite(state.particleTime) ? state.particleTime : (state && Number.isFinite(state.time) ? state.time : 0));

        const env = computeDynamicEnvironment(minutes, weights);
        const c = env.colors;

        // 1. 有机阶梯轮廓壳体（100% 落在 SKY_HORIZON_RECTS 内）
        fillSteppedShell(ctx, SKY_HORIZON_RECTS, c.skyTop, c.outline);

        // 2. 22 行连续平滑像素天空渐变（y = 3..24，精准贴合外轮廓内侧）
        for (let y = 3; y <= 24; y++) {
          const span = getSkyRowSpan(y);
          if (span) {
            px(ctx, span.minX, y, span.maxX - span.minX + 1, 1, skyColorAtRow(env, y));
          }
        }
        // R2 左右两侧底色补齐（x=6..8, x=107..109 在木柱下方）
        px(ctx, 6, 11, 3, 17, c.woodDark);
        px(ctx, 107, 11, 3, 17, c.woodDark);
        // y=25..27 露台栏杆底部暗影背景
        const lowerBg = mixHex(c.skyLow, c.hillNear, 0.55);
        px(ctx, 9, 25, 98, 3, lowerBg);

        // 3. 繁星平滑渐亮（黄昏 → 深夜 0 → 1，阴雨自动柔和隐去）
        if (env.starVis > 0.05) {
          const tw = reduced ? 0 : Math.floor(animTime * 1.8) % 2;
          const lanPropP = animPhase(state, 'skyLantern');
          for (let i = 0; i < STAR_POINTS.length; i++) {
            const sx = STAR_POINTS[i][0];
            const sy = STAR_POINTS[i][1];
            const sparkle = lanPropP >= 0 ? 1.0 : ((i + tw) % 2 === 0 ? 1.0 : 0.45);
            const col = mixHex(skyColorAtRow(env, sy), c.starBright, env.starVis * sparkle);
            clipSkyPx(ctx, sx, sy, 1, 1, col);
          }
        }

        // 4. 太阳连续弧线与云层遮挡淡化
        if (env.sun.visible && env.sun.alpha > 0.04) {
          const sx = env.sun.x;
          const sy = env.sun.y;
          const rowBg = skyColorAtRow(env, sy);
          const haloCol = mixHex(rowBg, c.sunHalo, env.sun.alpha * 0.46);
          const coreCol = mixHex(rowBg, c.sunCore, env.sun.alpha);
          clipSkyPx(ctx, sx - 2, sy - 1, 5, 3, haloCol);
          clipSkyPx(ctx, sx - 1, sy - 2, 3, 5, haloCol);
          clipSkyPx(ctx, sx - 1, sy - 1, 3, 3, coreCol);
        }

        // 5. 弯月连续弧线与柔光
        if (env.moon.visible && env.moon.alpha > 0.04) {
          const mx = env.moon.x;
          const my = env.moon.y;
          const rowBg = skyColorAtRow(env, my);
          const haloCol = mixHex(rowBg, c.moonCore, env.moon.alpha * 0.28);
          const moonCol = mixHex(rowBg, c.moonCore, env.moon.alpha);
          clipSkyPx(ctx, mx - 1, my - 1, 5, 5, haloCol);
          clipSkyPx(ctx, mx, my, 4, 4, moonCol);
          clipSkyPx(ctx, mx + 2, my + 1, 2, 2, rowBg); // 弯月缺口
        }

        // 6. 5 层云朵平滑浮现与漂移（随 cloudCover 从 0 → 1 柔和显形）
        for (let i = 0; i < CLOUD_BANKS.length; i++) {
          const cb = CLOUD_BANKS[i];
          const alpha = clamp((env.cloudCover - cb.threshold) / 0.24, 0, 1);
          if (alpha <= 0.03) continue;
          const span = getSkyRowSpan(cb.y);
          if (!span) continue;
          const trackW = span.maxX - span.minX + cb.w + 8;
          const drift = reduced ? 0 : Math.floor(animTime * env.windSpeed * cb.speed * 1.4);
          const cx = span.minX - cb.w + ((cb.baseX + drift) % trackW);
          const rowBgTop = skyColorAtRow(env, cb.y);
          const rowBgBot = skyColorAtRow(env, cb.y + 2);
          const litCol = mixHex(rowBgTop, c.cloudLit, alpha * 0.92);
          const shadeCol = mixHex(rowBgBot, c.cloudShade, alpha * 0.88);
          clipSkyPx(ctx, cx + 2, cb.y, cb.w - 4, 1, litCol);
          clipSkyPx(ctx, cx, cb.y + 1, cb.w, 1, litCol);
          clipSkyPx(ctx, cx + 1, cb.y + 2, cb.w - 2, 1, shadeCol);
        }

        // 7. 远景连绵山影与云海轮廓（y = 18..24）
        const farHeights = [
          [10, 21, 14], [24, 19, 18], [42, 20, 16], [58, 18, 20], [78, 20, 15], [93, 21, 14],
        ];
        for (let i = 0; i < farHeights.length; i++) {
          const fh = farHeights[i];
          clipSkyPx(ctx, fh[0], fh[1], fh[2], 25 - fh[1], c.hillFar);
          clipSkyPx(ctx, fh[0] + 2, fh[1] - 1, Math.max(2, fh[2] - 4), 1, c.hillFar);
        }
        const nearHeights = [
          [9, 22, 18], [27, 21, 22], [49, 22, 19], [68, 21, 21], [89, 22, 18],
        ];
        for (let i = 0; i < nearHeights.length; i++) {
          const nh = nearHeights[i];
          clipSkyPx(ctx, nh[0], nh[1], nh[2], 25 - nh[1], c.hillNear);
        }

        // 8. 观景台左右木檐与立柱
        px(ctx, 13, 6, 11, 2, c.woodMid);
        px(ctx, 13, 6, 11, 1, c.woodHi);
        px(ctx, 92, 6, 11, 2, c.woodMid);
        px(ctx, 92, 6, 11, 1, c.woodHi);
        px(ctx, 6, 11, 13, 2, c.woodMid);
        px(ctx, 6, 11, 13, 1, c.woodHi);
        px(ctx, 97, 11, 13, 2, c.woodMid);
        px(ctx, 97, 11, 13, 1, c.woodHi);
        // 左右立柱高光
        px(ctx, 7, 13, 2, 15, c.woodMid);
        px(ctx, 8, 13, 1, 15, c.woodHi);
        px(ctx, 107, 13, 2, 15, c.woodMid);
        px(ctx, 107, 13, 1, 15, c.woodHi);

        // 9. 观景台低矮木栏杆（y = 21..27，透出天际余晖）
        px(ctx, 9, 21, 98, 1, c.woodHi);
        px(ctx, 9, 22, 98, 1, c.woodMid);
        for (let rx = 15; rx <= 99; rx += 10) {
          px(ctx, rx, 23, 2, 5, c.woodMid);
          px(ctx, rx, 23, 1, 5, c.woodHi);
        }
        // 飘雪时的屋檐与栏杆积雪微霜（随 frostCover 平滑渐白）
        if (env.frostCover > 0.06) {
          const snowRim = mixHex(c.woodHi, c.snowTint, env.frostCover * 0.88);
          px(ctx, 13, 6, 10, 1, snowRim);
          px(ctx, 93, 6, 10, 1, snowRim);
          px(ctx, 7, 11, 11, 1, snowRim);
          px(ctx, 98, 11, 11, 1, snowRim);
          px(ctx, 10, 21, 96, 1, mixHex(c.woodHi, c.snowTint, env.frostCover * 0.72));
        }

        // 10. 物件 1：左侧「晴雨风铃」(x=8..19, y=11..26)
        const chimeP = animPhase(state, 'weatherChime');
        const windSway = reduced ? 0 : (chimeP === 1 ? 1 : (env.windSpeed > 1.7 && Math.floor(animTime * 2.5) % 2 === 1 ? 1 : 0));
        px(ctx, 13, 13, 1, 2, c.woodDark);
        px(ctx, 11, 15, 5, 4, c.chimeGlass);
        px(ctx, 12, 15, 3, 1, c.snowTint);
        px(ctx, 12, 16, 1, 2, c.snowTint);
        if (env.lampGlow > 0.25) {
          px(ctx, 14, 17, 1, 1, mixHex(c.chimeGlass, c.lampCore, env.lampGlow * 0.7));
        }
        // 风铃飘带
        px(ctx, 13 + windSway, 19, 1, 4, c.chimeRibbon);
        px(ctx, 13 + windSway, 23, 2, 1, c.chimeRibbon);
        if (chimeP >= 0) {
          // 互动时飘出音符微光
          px(ctx, 17, 14 + chimeP, 1, 2, c.lampCore);
          px(ctx, 18, 14 + chimeP, 1, 1, c.lampHalo);
        }

        // 11. 物件 2：中右侧「暖光气象灯 + 观景星标」(x=62..83, y=12..26，与居中宠物错位不遮挡)
        const lanP = animPhase(state, 'skyLantern');
        const effectiveLamp = clamp(env.lampGlow + (lanP >= 0 ? 0.45 : 0), 0, 1);
        if (effectiveLamp > 0.06) {
          // 柔和分层暖黄晕光（使用 mixHex 叠底，0 rgba、0 越界）
          const haloOuter = mixHex(skyColorAtRow(env, 17), c.lampHalo, effectiveLamp * 0.30);
          const haloInner = mixHex(skyColorAtRow(env, 17), c.lampHalo, effectiveLamp * 0.54);
          clipSkyPx(ctx, 66, 13, 16, 8, haloOuter);
          clipSkyPx(ctx, 68, 14, 12, 6, haloInner);
        }
        // 灯柱与灯罩 (x=70..77)
        px(ctx, 72, 20, 4, 8, c.woodDark);
        px(ctx, 73, 20, 2, 8, c.woodMid);
        px(ctx, 73, 12, 2, 1, c.woodHi); // 顶针
        px(ctx, 70, 13, 8, 1, c.woodDark);
        px(ctx, 71, 14, 6, 6, c.woodDark);
        const glassDay = mixHex(c.chimeGlass, c.lampHalo, effectiveLamp * 0.88);
        const coreLit = mixHex(c.chimeGlass, c.lampCore, clamp(effectiveLamp * 1.18, 0, 1));
        px(ctx, 72, 15, 4, 4, glassDay);
        px(ctx, 73, 16, 2, 2, lanP === 1 ? c.snowTint : coreLit);
        // 互动流星动画（skyLantern phase 0/1 必然产生确定性像素差异）
        if (lanP >= 0) {
          const mx = 52 + lanP * 7;
          clipSkyPx(ctx, mx, 8, 5, 1, c.starBright);
          clipSkyPx(ctx, mx + 4, 9, 2, 1, c.lampCore);
        }

        // 12. 物件 3：右侧「檐下雨露盆栽」(x=94..107, y=13..27)
        const plantP = animPhase(state, 'rainSaucerPlant');
        const pSway = plantP === 1 ? 1 : 0;
        // 小接雨水碗 (x=94..97, y=25..27)
        px(ctx, 94, 26, 4, 2, c.pot);
        px(ctx, 94, 25, 4, 1, c.woodHi);
        if (env.rainAmount > 0.15) {
          const waterCol = mixHex(c.woodHi, c.rainTint, clamp(env.rainAmount * 0.9, 0, 1));
          px(ctx, 95, 25, 2, 1, waterCol);
          if (!reduced && Math.floor(animTime * 4) % 2 === 0) {
            px(ctx, 95, 24, 1, 1, c.snowTint);
          }
        } else if (env.frostCover > 0.25) {
          px(ctx, 95, 25, 2, 1, mixHex(c.woodHi, c.snowTint, env.frostCover * 0.85));
        }
        // 陶土盆栽 (x=98..106, y=15..27)
        px(ctx, 99, 23, 6, 5, c.pot);
        px(ctx, 98, 22, 8, 1, c.outline);
        px(ctx, 100 + pSway, 17, 4, 5, c.leaf);
        px(ctx, 98 + pSway, 19, 3, 2, c.leafHi);
        px(ctx, 104 - pSway, 18, 3, 3, c.leaf);
        px(ctx, 101 + pSway, 15, 2, 2, c.leafHi);
        if (plantP >= 0) {
          px(ctx, 97, 16 - plantP, 1, 1, c.lampCore);
        }

        // 13. 细雨平滑粒子层（随 rainAmount 0 → 1 渐起渐停，严格裁剪在天空 interior 内）
        if (env.rainAmount > 0.04) {
          const count = Math.round(env.rainAmount * 20);
          const crispRain = mixHex(c.rainTint, c.snowTint, 0.36);
          for (let i = 0; i < count; i++) {
            const dropAlpha = clamp((env.rainAmount - i / 22) * 2.3, 0, 1) * 0.86;
            if (dropAlpha <= 0.05) continue;
            const seedX = (i * 19 + 11) % 88;
            const seedY = (i * 7 + 3) % 21;
            const fall = reduced ? 0 : Math.floor(animTime * (17 + (i % 3) * 3));
            const ry = 4 + ((seedY + fall) % 21);
            const rx = 14 + ((seedX - Math.floor(fall * 0.45) + 880) % 88);
            const col = mixHex(skyColorAtRow(env, ry), crispRain, dropAlpha);
            clipSkyPx(ctx, rx, ry, 1, 2, col);
            if (ry < 23) {
              clipSkyPx(ctx, rx - 1, ry + 2, 1, 1, mixHex(skyColorAtRow(env, ry + 2), crispRain, dropAlpha * 0.72));
            }
          }
        }

        // 14. 轻雪平滑粒子层（随 snowAmount 0 → 1 渐起渐停，温柔飘落）
        if (env.snowAmount > 0.04) {
          const count = Math.round(env.snowAmount * 20);
          for (let i = 0; i < count; i++) {
            const flakeAlpha = clamp((env.snowAmount - i / 22) * 2.4, 0, 1) * 0.92;
            if (flakeAlpha <= 0.05) continue;
            const seedX = (i * 23 + 7) % 92;
            const seedY = (i * 11 + 2) % 21;
            const fall = reduced ? 0 : Math.floor(animTime * (4.2 + (i % 3) * 1.1));
            const sway = reduced ? 0 : Math.round(Math.sin(animTime * 1.8 + i * 1.3));
            const sy = 4 + ((seedY + fall) % 21);
            const sx = 12 + ((seedX + sway + 920) % 92);
            const col = mixHex(skyColorAtRow(env, sy), c.snowTint, flakeAlpha);
            clipSkyPx(ctx, sx, sy, 1, 1, col);
          }
        }

        // 15. 观景木地板（行 28..31，footRow = 28）
        px(ctx, 3, 28, 110, 4, c.deckTop);
        px(ctx, 3, 28, 110, 1, c.deckHi);
        for (let dx = 18; dx <= 98; dx += 16) {
          px(ctx, dx, 29, 1, 3, c.deckFront);
        }
        // 暖灯在木地板上的暖色倒影
        if (effectiveLamp > 0.15) {
          const floorGlow = mixHex(c.deckTop, c.lampHalo, effectiveLamp * 0.38);
          px(ctx, 64, 28, 20, 2, floorGlow);
        }
        // 雨天地面水波反光与细微雨花
        if (env.wetSheen > 0.15) {
          const sheenCol = mixHex(c.deckTop, c.rainTint, env.wetSheen * 0.42);
          px(ctx, 24, 29, 12, 1, sheenCol);
          px(ctx, 74, 30, 14, 1, sheenCol);
          if (!reduced && env.rainAmount > 0.35) {
            const sp = Math.floor(animTime * 5) % 3;
            px(ctx, 26 + sp * 4, 28, 2, 1, c.snowTint);
            px(ctx, 76 + ((sp + 1) % 3) * 4, 28, 2, 1, c.snowTint);
          }
        }
      }

      function drawSkyHorizonForeground(ctx, state) {
        const minutes = state && Number.isFinite(state.minutesOfDay) ? state.minutesOfDay : 510;
        const weights = (state && state.weatherWeights) || { clear: 1, cloudy: 0, rain: 0, snow: 0 };
        const env = computeDynamicEnvironment(minutes, weights);
        const c = env.colors;
        // 前景甲板沿（行 32..33）+ 底部结构阴影（行 34）+ 左右木栏角柱
        px(ctx, 3, 32, 110, 1, c.deckFront);
        px(ctx, 4, 33, 108, 1, c.deckEdge);
        px(ctx, 14, 34, 8, 1, c.outline);
        px(ctx, 94, 34, 8, 1, c.outline);
        px(ctx, 6, 26, 3, 6, c.woodDark);
        px(ctx, 7, 26, 1, 5, c.woodHi);
        px(ctx, 107, 26, 3, 6, c.woodDark);
        px(ctx, 108, 26, 1, 5, c.woodHi);
      }

      /* 供 desktop/shared/pet-backgrounds.js 直接挂载的完整定义对象 */
      const SKY_HORIZON_DEF = Object.freeze({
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
        props: SKY_HORIZON_PROPS,
        palette: Object.freeze({
          focus: DAY_NIGHT_KEYFRAMES[3].colors,
          shortBreak: DAY_NIGHT_KEYFRAMES[4].colors,
          longBreak: DAY_NIGHT_KEYFRAMES[8].colors,
        }),
        drawBackdrop: drawSkyHorizonBackdrop,
        drawForeground: drawSkyHorizonForeground,
      });

      /* ---------- 4. 网页主窗书桌自适应宽幅动态皮肤（Web-A） ---------- */
      function drawWebDynamicDesk(ctx, logicalWidth, state) {
        const w = Math.max(88, Math.round(logicalWidth || 168));
        const reduced = Boolean(state && state.reducedMotion);
        const minutes = state && Number.isFinite(state.minutesOfDay) ? state.minutesOfDay : 510;
        const weights = (state && state.weatherWeights) || { clear: 1, cloudy: 0, rain: 0, snow: 0 };
        const animTime = reduced ? 0 : (state && Number.isFinite(state.particleTime) ? state.particleTime : 0);
        const env = computeDynamicEnvironment(minutes, weights);
        const c = env.colors;

        // 墙面随昼夜温和变色（奶油暖墙 ↔ 温柔夜蓝墙，确保宠物清晰）
        const wallBase = mixHex('#39405C', '#FDF5EB', clamp(0.18 + env.dayFactor * 0.82, 0, 1));
        const wallColor = mixHex(wallBase, c.skyLow, 0.14);
        px(ctx, 0, 0, w, 28, wallColor);

        // 宽幅观景窗（自适应宽度居中偏左，留出盆栽与书堆空间）
        const winX = Math.max(12, Math.round(w * 0.14));
        const winW = Math.max(44, Math.min(w - 36, Math.round(w * 0.64)));
        const winY = 2;
        const winH = 19;
        px(ctx, winX - 1, winY - 1, winW + 2, winH + 2, c.woodDark);
        px(ctx, winX, winY, winW, winH, c.woodHi);
        const ix = winX + 1;
        const iy = winY + 1;
        const iw = winW - 2;
        const ih = winH - 2;

        for (let r = 0; r < ih; r++) {
          const skyRow = Math.round(3 + (r / Math.max(1, ih - 1)) * 21);
          px(ctx, ix, iy + r, iw, 1, skyColorAtRow(env, skyRow));
        }
        // 窗内星点
        if (env.starVis > 0.06) {
          const tw = reduced ? 0 : Math.floor(animTime * 1.8) % 2;
          for (let i = 0; i < 8; i++) {
            const sx = ix + 4 + Math.round(((i * 17 + 5) % 100) / 100 * (iw - 8));
            const sy = iy + 2 + (i % 6);
            const col = mixHex(skyColorAtRow(env, 5 + (i % 6)), c.starBright, env.starVis * ((i + tw) % 2 === 0 ? 1 : 0.45));
            px(ctx, sx, sy, 1, 1, col);
          }
        }
        // 窗内太阳/月亮
        if (env.sun.visible && env.sun.alpha > 0.04) {
          const su = (env.sun.x - 24) / 64;
          const sx = ix + 4 + Math.round(clamp(su, 0, 1) * (iw - 10));
          const sy = iy + Math.round(clamp((env.sun.y - 4) / 16, 0.1, 0.8) * (ih - 5));
          px(ctx, sx - 1, sy - 1, 5, 5, mixHex(c.skyMid, c.sunHalo, env.sun.alpha * 0.45));
          px(ctx, sx, sy, 3, 3, mixHex(c.skyMid, c.sunCore, env.sun.alpha));
        }
        if (env.moon.visible && env.moon.alpha > 0.04) {
          const mu = (env.moon.x - 26) / 60;
          const mx = ix + 4 + Math.round(clamp(mu, 0, 1) * (iw - 10));
          const my = iy + Math.round(clamp((env.moon.y - 4) / 14, 0.1, 0.72) * (ih - 5));
          px(ctx, mx, my, 4, 4, mixHex(c.skyTop, c.moonCore, env.moon.alpha));
          px(ctx, mx + 2, my + 1, 2, 2, c.skyTop);
        }
        // 窗内云朵
        for (let i = 0; i < 4; i++) {
          const cb = CLOUD_BANKS[i];
          const alpha = clamp((env.cloudCover - cb.threshold) / 0.24, 0, 1);
          if (alpha <= 0.04) continue;
          const drift = reduced ? 0 : Math.floor(animTime * env.windSpeed * cb.speed * 1.4);
          const cw = 12;
          const cx = ix + ((i * 29 + drift) % Math.max(12, iw - cw));
          const cy = iy + 2 + (i % 3) * 3;
          px(ctx, cx + 2, cy, cw - 4, 1, mixHex(c.skyMid, c.cloudLit, alpha * 0.9));
          px(ctx, cx, cy + 1, cw, 1, mixHex(c.skyMid, c.cloudLit, alpha * 0.9));
          px(ctx, cx + 1, cy + 2, cw - 2, 1, mixHex(c.skyMid, c.cloudShade, alpha * 0.85));
        }
        // 窗内远山
        px(ctx, ix, iy + ih - 4, iw, 4, c.hillFar);
        px(ctx, ix + Math.round(iw * 0.15), iy + ih - 5, Math.round(iw * 0.3), 2, c.hillFar);
        px(ctx, ix + Math.round(iw * 0.55), iy + ih - 5, Math.round(iw * 0.28), 2, c.hillFar);
        px(ctx, ix, iy + ih - 2, iw, 2, c.hillNear);
        // 窗内细雨/飘雪
        if (env.rainAmount > 0.04) {
          const cnt = Math.round(env.rainAmount * 16);
          for (let i = 0; i < cnt; i++) {
            const a = clamp((env.rainAmount - i / 18) * 2.2, 0, 1) * 0.72;
            if (a <= 0.05) continue;
            const fall = reduced ? 0 : Math.floor(animTime * (16 + (i % 3) * 3));
            const ry = iy + ((i * 5 + fall) % (ih - 2));
            const rx = ix + (((i * 19) - Math.floor(fall * 0.4) + iw * 10) % (iw - 1));
            px(ctx, rx, ry, 1, 2, mixHex(c.skyMid, c.rainTint, a));
          }
        }
        if (env.snowAmount > 0.04) {
          const cnt = Math.round(env.snowAmount * 18);
          for (let i = 0; i < cnt; i++) {
            const a = clamp((env.snowAmount - i / 20) * 2.4, 0, 1) * 0.92;
            if (a <= 0.05) continue;
            const fall = reduced ? 0 : Math.floor(animTime * (4 + (i % 3)));
            const sway = reduced ? 0 : Math.round(Math.sin(animTime * 1.8 + i));
            const sy = iy + ((i * 7 + fall) % (ih - 1));
            const sx = ix + (((i * 23) + sway + iw * 10) % (iw - 1));
            px(ctx, sx, sy, 1, 1, mixHex(c.skyMid, c.snowTint, a));
          }
        }
        // 细窗棂
        const midX = ix + Math.floor(iw / 2);
        px(ctx, midX, iy, 1, ih, c.woodMid);
        px(ctx, ix, iy + Math.floor(ih * 0.62), iw, 1, c.woodMid);
        // 窗台暖灯投影
        if (env.lampGlow > 0.1) {
          const lampX = Math.min(w - 14, winX + winW + 4);
          px(ctx, lampX - 2, 16, 8, 8, mixHex(wallColor, c.lampHalo, env.lampGlow * 0.34));
          px(ctx, lampX, 18, 4, 3, c.woodDark);
          px(ctx, lampX + 1, 19, 2, 2, c.lampCore);
          px(ctx, lampX + 1, 21, 2, 7, c.woodMid);
        }

        // 桌面（y = 28..35，严守 DESK_TOP_Y = 28）
        px(ctx, 0, 28, w, 8, c.deckTop);
        px(ctx, 0, 28, w, 1, c.deckEdge);
        px(ctx, 0, 29, w, 1, c.deckHi);
        px(ctx, 0, 34, w, 2, c.deckFront);
        // 左盆栽
        px(ctx, 5, 24, 5, 4, c.pot);
        px(ctx, 4, 23, 7, 1, c.outline);
        px(ctx, 6, 19, 3, 4, c.leaf);
        px(ctx, 5, 20, 2, 2, c.leafHi);
        // 右小书堆
        px(ctx, w - 16, 25, 11, 3, '#D96B59');
        px(ctx, w - 15, 26, 9, 1, '#FFFDF8');
        px(ctx, w - 14, 22, 8, 3, '#F2C572');
        px(ctx, w - 13, 23, 6, 1, '#FFFDF8');
        return env;
      }

      return Object.freeze({
        CANVAS_WIDTH: CANVAS_WIDTH,
        CANVAS_HEIGHT: CANVAS_HEIGHT,
        FOOT_ROW: FOOT_ROW,
        WEATHER_TYPES: WEATHER_TYPES,
        WEATHER_META: WEATHER_META,
        DAY_NIGHT_KEYFRAMES: DAY_NIGHT_KEYFRAMES,
        SKY_HORIZON_RECTS: SKY_HORIZON_RECTS,
        SKY_HORIZON_PROPS: SKY_HORIZON_PROPS,
        SKY_HORIZON_DEF: SKY_HORIZON_DEF,
        mixHex: mixHex,
        smootherstep: smootherstep,
        sampleDayNightPalette: sampleDayNightPalette,
        createWeatherState: createWeatherState,
        setTargetWeather: setTargetWeather,
        stepWeatherState: stepWeatherState,
        computeDynamicEnvironment: computeDynamicEnvironment,
        drawSkyHorizonBackdrop: drawSkyHorizonBackdrop,
        drawSkyHorizonForeground: drawSkyHorizonForeground,
        drawWebDynamicDesk: drawWebDynamicDesk,
        pointInRects: pointInRects,
      });
  })();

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
    WeatherEngine: WeatherEngine,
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
