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

  /* 4 Affection Accessories Pixel Matrices (overlay using getPoseMetrics anchors) */
  const CROWN_GRID = Object.freeze([
    '.k.k.k.',
    'kgkgkgk',
    'kggcggk',
    '.kkkkk.',
  ]);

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
    if (pose === 'walk2' || pose === 'sit' || pose === 'sitBlink') headY += 1;
    if (pose === 'petSquish') headY += 2;
    if (pose === 'focus1' || pose === 'focus2') headY += isPenguin ? 1 : 2;
    if (pose === 'sleep1') headY = isPenguin ? 10 : 9;
    if (pose === 'sleep2') headY = isPenguin ? 11 : 10;
    if (pose === 'celebrate1') headY -= 2;
    if (pose === 'celebrate2') headY -= 1;

    const neckY = isPenguin ? headY + 9 : pose === 'petSquish' ? headY + 9 : headY + 10;
    const crownY = Math.max(0, headY - 3);
    return Object.freeze({
      headY: headY,
      neckY: neckY,
      charmY: neckY + 1,
      crownX: 9,
      crownY: crownY,
      mouthX: 12,
      mouthY: headY + 7,
      isSleep: pose === 'sleep1' || pose === 'sleep2',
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
      },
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

  function spawnParticles(state, x, y, kind, count, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const confetti = ['#E25947', '#F6C453', '#6DC497', '#7BAEEB'];
    const treat = TREATS[TREAT_BY_SPECIES[state.species]] || TREATS.driedFish;
    for (let i = 0; i < count; i++) {
      state.particles.push({
        x: x + (rand() - 0.5) * 12,
        y: y + (rand() - 0.5) * 4,
        vx: (rand() - 0.5) * 16,
        vy: kind === 'zzz' ? -7 : -14 - rand() * 12,
        life: kind === 'zzz' ? 1.3 : 0.75 + rand() * 0.35,
        kind: kind,
        color:
          kind === 'confetti'
            ? confetti[i % confetti.length]
            : kind === 'crumb'
              ? treat.crumbColor
              : kind === 'zzz'
                ? '#8F7A6E'
                : '#E86161',
      });
    }
    if (state.particles.length > 28) {
      state.particles.splice(0, state.particles.length - 28);
    }
  }

  function triggerPixelReaction(state, type, payload, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const p = payload && typeof payload === 'object' ? payload : {};
    const boost = Math.max(0.8, Math.min(2, state.modifiers.actionBoost || 1));
    const defaultDurations = { greet: 900, pet: 1100, celebrate: 2200, eat: 1600, levelUp: 2800 };
    const duration =
      typeof p.durationMs === 'number' && p.durationMs > 0
        ? p.durationMs / 1000
        : (defaultDurations[type] || 1100) / 1000;

    let treat = null;
    if (type === 'eat') {
      const treatId = p.treatId && TREATS[p.treatId] ? p.treatId : TREAT_BY_SPECIES[state.species];
      // Land treat 18-26px away so pet visibly scurries over and finishes within 1600ms!
      const goRight = state.x < (state.minX + state.maxX) * 0.52;
      const landX = Math.max(
        state.minX + 6,
        Math.min(state.maxX + 12, Math.round(state.x + (goRight ? 24 : -14)))
      );
      const startX = goRight ? Math.min(state.stageWidth - 8, landX + 16) : Math.max(6, landX - 16);
      treat = {
        id: treatId,
        startX: startX,
        x: startX,
        y: 6,
        landX: landX,
        landY: DESK_TOP_Y - TREAT_HEIGHT + 1,
        flyDuration: 0.32,
        landed: false,
        bites: 4,
        biteTimer: 0,
      };
    }

    state.reaction = {
      type: type,
      elapsed: 0,
      duration: duration,
      boost: boost,
      treat: treat,
    };

    const particleCount = [2, 3, 4, 6][Math.min(3, Math.max(0, state.modifiers.tier || 0))];
    if (!state.reducedMotion) {
      if (type === 'pet' || type === 'greet') {
        spawnParticles(state, state.x + 12, PET_GROUND_Y + 4, 'heart', particleCount, rand);
      } else if (type === 'celebrate' || type === 'levelUp') {
        spawnParticles(state, state.x + 12, PET_GROUND_Y + 2, 'confetti', particleCount + 4, rand);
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

    /* 1. Active Reaction Override */
    if (state.reaction) {
      const rx = state.reaction;
      rx.elapsed += dt;
      const hopLift = Math.round(2 + (rx.boost - 1) * 3);

      if (rx.type === 'pet') {
        if (rx.elapsed < 0.16) {
          state.pose = 'petSquish';
        } else if (rx.elapsed < 0.48) {
          state.pose = 'petHappy';
          state.y = PET_GROUND_Y - hopLift;
        } else {
          state.pose = 'petHappy';
        }
      } else if (rx.type === 'greet') {
        state.pose = rx.elapsed < 0.35 ? 'celebrate2' : 'petHappy';
        if (rx.elapsed >= 0.1 && rx.elapsed < 0.35) state.y = PET_GROUND_Y - hopLift;
      } else if (rx.type === 'celebrate' || rx.type === 'levelUp') {
        const beat = Math.floor(rx.elapsed / 0.24) % 2;
        state.pose = beat === 0 ? 'celebrate1' : 'celebrate2';
        state.y = beat === 0 ? PET_GROUND_Y - (hopLift + 2) : PET_GROUND_Y;
      } else if (rx.type === 'eat' && rx.treat) {
        const tr = rx.treat;
        if (!tr.landed) {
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
              }
            }
          } else {
            state.pose = 'petHappy';
          }
        }
      }

      if (rx.elapsed >= rx.duration) {
        state.reaction = null;
      }
    } else if (state.ambientAction === 'focus') {
      /* 2. Focus Ambient: calmly walk to study spot & read pixel book / wear headphones */
      const studyX = Math.round(state.stageWidth * 0.36);
      const distF = studyX - state.x;
      if (Math.abs(distF) > 1.8) {
        state.facing = distF > 0 ? 1 : -1;
        state.x += Math.sign(distF) * 24 * dt;
        state.pose = WALK_CYCLE[state.walkCycleIdx];
      } else {
        state.x = studyX;
        state.facing = 1;
        state.pose = Math.floor(state.time * 1.4) % 2 === 0 ? 'focus1' : 'focus2';
      }
    } else if (state.ambientAction === 'longBreak') {
      /* 3. Long Break Ambient: curled nap + gentle Zzz */
      state.pose = Math.floor(state.time * 1.2) % 2 === 0 ? 'sleep1' : 'sleep2';
      if (rand() < dt * 1.1) {
        spawnParticles(state, state.x + 14, PET_GROUND_Y + 8, 'zzz', 1, rand);
      }
    } else if (state.ambientAction === 'shortBreak') {
      /* 4. Short Break Ambient: relaxed wagging / occasional stretch hop */
      const phase = Math.floor(state.time * 1.6) % 4;
      state.pose = phase === 3 ? 'petHappy' : state.isBlinking ? 'sitBlink' : 'sit';
    } else {
      /* 5. Idle Ambient: Autonomous stroll / sit / occasional nap / walk-to-click */
      if (state.subState === 'goto' && typeof state.targetX === 'number') {
        const dg = state.targetX - state.x;
        if (Math.abs(dg) > 1.8) {
          state.facing = dg > 0 ? 1 : -1;
          state.x += Math.sign(dg) * 32 * dt;
          state.pose = WALK_CYCLE[state.walkCycleIdx];
        } else {
          state.x = state.targetX;
          state.targetX = null;
          state.subState = 'sit';
          state.subTimer = 2.4;
          state.pose = 'petHappy';
        }
      } else {
        state.subTimer -= dt;
        if (state.subTimer <= 0) {
          const roll = rand();
          if (state.subState === 'walk') {
            state.subState = roll < 0.78 ? 'sit' : 'nap';
            state.subTimer = state.subState === 'nap' ? 3.2 : 2.0 + rand() * 1.8;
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
          state.pose = state.isBlinking ? 'sitBlink' : state.walkCycleIdx < 2 ? 'sit' : 'stand';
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
    WALK_CYCLE: WALK_CYCLE,
    TREAT_BY_SPECIES: TREAT_BY_SPECIES,
    PALETTES: PALETTES,
    TREATS: TREATS,
    CROWN_GRID: CROWN_GRID,
    DESK_THEMES: DESK_THEMES,
    FRAMES: FRAMES,
    ANCHORS: ANCHORS,
    MINI_HEADS: MINI_HEADS,
    getPoseMetrics: getPoseMetrics,
    buildPetFrameGrid: buildPetFrameGrid,
    buildMiniPixelSvg: buildMiniPixelSvg,
    createPixelStageState: createPixelStageState,
    resizePixelStage: resizePixelStage,
    triggerPixelReaction: triggerPixelReaction,
    commandWalkTo: commandWalkTo,
    stepPixelStage: stepPixelStage,
  });
});
