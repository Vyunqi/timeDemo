(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroPetPlay = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ======================================================================
     timeDemo 宠物 V2 交互玩法纯核心（无 DOM、无隐式 Date.now()、Node 可测）
     - 独立存储键 timeDemo.play.v1（仅重逢时间戳与今日已拆纸条数）
     - 严格纯情感反馈：不写入 bond/shop 存储，不产生金币/好感
     ====================================================================== */

  const PLAY_SCHEMA_VERSION = 1;
  const PLAY_STORAGE_KEY = 'timeDemo.play.v1';
  const SPRITE_SIZE = 24;
  const DESK_TOP_Y = 28;
  const PET_GROUND_Y = 7;
  const STAGE_LOGICAL_HEIGHT = 36;
  const TOY_SIZE = 10;
  const TOY_REST_Y = DESK_TOP_Y - 9;
  const TOY_MIN_X = 8;
  const TOY_RIGHT_MARGIN = 18;
  const TOY_TTL = 11;
  const TOY_BATS_MAX = 2;
  const GRAVITY = 125;
  const DROP_GRAVITY = 210;
  const TOY_MAX_VX = 150;
  const TOY_MAX_VY = 115;
  const TOY_DOWN_MAX_VY = 60;
  const LONG_PRESS_MS = 380;
  const MOVE_THRESHOLD = 8;
  const DOUBLE_TAP_MS = 300;
  const DOUBLE_TAP_DIST = 10;
  const PART_COOLDOWN_MS = 600;
  const PURR_MAX_SECONDS = 4;
  const PURR_AUTO_DEFAULT = 1.8;
  const PURR_HEART_INTERVAL = 0.5;
  const AMBIENT_INITIAL = 6.8;
  const AMBIENT_RESET_MIN = 5.4;
  const AMBIENT_RESET_SPAN = 3.0;
  const GIFT_IDLE_SECONDS = 12;
  const GIFT_COOLDOWN_MS = 240000;
  const GIFT_TTL = 14;
  const REUNION_GAP_MS = 6 * 60 * 60 * 1000;
  const HOVER_LOOK_SECONDS = 0.45;
  const MAX_PARTICLES = 28;
  const PARTICLE_LIMIT = MAX_PARTICLES;

  const SPECIES_IDS = Object.freeze(['cat', 'dog', 'redPanda', 'penguin']);
  const MODES = Object.freeze(['focus', 'shortBreak', 'longBreak']);
  const STATUSES = Object.freeze(['idle', 'running', 'paused', 'completed']);
  const HOUR_BUCKETS = Object.freeze([0, 1, 2, 3]);

  function isValidSpecies(value) {
    return typeof value === 'string' && SPECIES_IDS.indexOf(value) !== -1;
  }

  function normalizeSpecies(value) {
    return isValidSpecies(value) ? value : 'cat';
  }

  function normalizeLevelIndex(value) {
    if (typeof value !== 'number' || !isFinite(value)) return 0;
    return Math.max(0, Math.min(4, Math.floor(value)));
  }

  function normalizeHourBucket(value) {
    if (typeof value !== 'number' || !isFinite(value)) return 1;
    const v = Math.floor(value);
    if (v < 0) return 0;
    if (v > 3) return 3;
    return v;
  }

  function getHourBucketForHour(hour) {
    if (typeof hour !== 'number' || !isFinite(hour)) return 1;
    const h = Math.floor(hour);
    if (h >= 5 && h <= 10) return 0;
    if (h >= 11 && h <= 13) return 1;
    if (h >= 14 && h <= 16) return 2;
    return 3;
  }

  function clamp(value, min, max) {
    if (typeof value !== 'number' || !isFinite(value)) return min;
    return Math.max(min, Math.min(max, value));
  }

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function freezeAsset(entry) {
    Object.freeze(entry.palette);
    Object.freeze(entry.grid);
    return Object.freeze(entry);
  }

  /* ======================================================================
     1. 像素微资产：PLAY_TOYS / EMOTE_ICONS / GIFT_ITEMS（全部 10×10）
     ====================================================================== */

  const PLAY_TOYS = Object.freeze({
    yarnBall: freezeAsset({
      id: 'yarnBall',
      name: '珊瑚毛线球',
      species: 'cat',
      restitution: 0.62,
      friction: 0.9,
      particleColor: '#F4A3A3',
      palette: { k: '#5A392B', a: '#E87A7A', l: '#FBC5C5', s: '#C65252' },
      grid: [
        '..kkkkkk..',
        '.kallllak.',
        'kalssaaalk',
        'kasaalssak',
        'klssaaslak',
        'kaasslaask',
        'ksaaassask',
        '.kssssssk.',
        '..kkkkkk..',
        '..........',
      ],
    }),
    bounceBall: freezeAsset({
      id: 'bounceBall',
      name: '弹力小骨球',
      species: 'dog',
      restitution: 0.68,
      friction: 0.89,
      particleColor: '#F6C453',
      palette: { k: '#543527', a: '#F4B95A', l: '#FFF1C6', s: '#D48D32', b: '#FFFBF4' },
      grid: [
        '..kkkkkk..',
        '.kallbbak.',
        'kalbbbbalk',
        'kaabbbbaak',
        'kaaaaaasak',
        'kssaaaassk',
        'ksssssassk',
        '.kssssssk.',
        '..kkkkkk..',
        '..........',
      ],
    }),
    bambooBall: freezeAsset({
      id: 'bambooBall',
      name: '迷你竹笋球',
      species: 'redPanda',
      restitution: 0.52,
      friction: 0.88,
      particleColor: '#96CF73',
      palette: { k: '#4D2F24', a: '#84C668', l: '#C7EBA6', s: '#589444', d: '#F2E5C6' },
      grid: [
        '...kkkk...',
        '..kllllk..',
        '.kladdalk.',
        'kaaddddsak',
        'kaalllasak',
        'ksaaaaassk',
        'ksssssassk',
        '.kssssssk.',
        '..kkkkkk..',
        '..........',
      ],
    }),
    snowBall: freezeAsset({
      id: 'snowBall',
      name: '滚滚小雪球',
      species: 'penguin',
      restitution: 0.55,
      friction: 0.94,
      particleColor: '#A9D2F2',
      palette: { k: '#384656', a: '#DDF0FC', l: '#FFFFFF', s: '#9EC2E0' },
      grid: [
        '..kkkkkk..',
        '.klllllak.',
        'klllaaaalk',
        'klaaaaaask',
        'kaaaaaassk',
        'ksaaaasssk',
        'ksssssassk',
        '.kssssssk.',
        '..kkkkkk..',
        '..........',
      ],
    }),
  });

  const EMOTE_ICONS = Object.freeze({
    heart: freezeAsset({
      key: 'heart',
      name: '爱心',
      palette: { k: '#5A392B', r: '#E86161', h: '#FFFDF8', s: '#C94444' },
      grid: [
        '..........',
        '.kk..kk...',
        'krrkkrrk..',
        'krhrrrrk..',
        'krrrrrsk..',
        '.krrrrk...',
        '..krrk....',
        '...kk.....',
        '..........',
        '..........',
      ],
    }),
    note: freezeAsset({
      key: 'note',
      name: '音符',
      palette: { k: '#5A392B', a: '#E87B5A', h: '#FCE0C8' },
      grid: [
        '....kkkk..',
        '...kaaaak.',
        '...kakkak.',
        '...ka..ka.',
        '.kkka..ka.',
        'khaka.kka.',
        'kaak.khak.',
        '.kk..kaak.',
        '......kk..',
        '..........',
      ],
    }),
    question: freezeAsset({
      key: 'question',
      name: '问号',
      palette: { k: '#5A392B', a: '#D98C4A', h: '#FCE4C6' },
      grid: [
        '..kkkkk...',
        '.khaaakk..',
        '.kak..kak.',
        '..k...kak.',
        '.....kak..',
        '....kak...',
        '....kk....',
        '..........',
        '....kk....',
        '....kk....',
      ],
    }),
    zzz: freezeAsset({
      key: 'zzz',
      name: '睡觉',
      palette: { k: '#5A392B', a: '#7F96B2' },
      grid: [
        '.....kkkk.',
        '.....aaak.',
        '......ak..',
        '.....kaak.',
        '.kkkk.....',
        '.aaak.....',
        '..ak......',
        '.kaak.....',
        '..........',
        '..........',
      ],
    }),
    star: freezeAsset({
      key: 'star',
      name: '闪亮星',
      palette: { k: '#5A392B', g: '#F6C453', r: '#FFF7D6' },
      grid: [
        '....kk....',
        '...kgrk...',
        '..kggrgk..',
        'kkggrrggkk',
        'kgrrrrrggk',
        '.kkggggkk.',
        '..kgkkgk..',
        '.kgk..kgk.',
        '..k....k..',
        '..........',
      ],
    }),
    gift: freezeAsset({
      key: 'gift',
      name: '小礼物',
      palette: { k: '#5A392B', r: '#E26258', b: '#FFF4DC', g: '#F6C453' },
      grid: [
        '..kk..kk..',
        '.krrkkrrk.',
        'kkkkkkkkkk',
        'kbbgbbgbbk',
        'kbbgbbgbbk',
        'kggggggggk',
        'kbbgbbgbbk',
        'kbbgbbgbbk',
        '.kkkkkkkk.',
        '..........',
      ],
    }),
    blush: freezeAsset({
      key: 'blush',
      name: '害羞',
      palette: { k: '#5A392B', p: '#F4979C', h: '#FFD8DC', b: '#79B4DB' },
      grid: [
        '.......k..',
        '......kbk.',
        '......kbk.',
        '.kkk...k..',
        'kphpk.kkk.',
        'kpppk.phpk',
        '.kkk..pppk',
        '......kkk.',
        '..........',
        '..........',
      ],
    }),
    exclaim: freezeAsset({
      key: 'exclaim',
      name: '惊奇',
      palette: { k: '#5A392B', r: '#E25B4A', h: '#FFD3C8' },
      grid: [
        '...kkkk...',
        '...khrk...',
        '...krrk...',
        '...krrk...',
        '...krrk...',
        '....kk....',
        '..........',
        '...kkkk...',
        '...krrk...',
        '....kk....',
      ],
    }),
  });

  /* 4 款物种专属 10×10 小礼物（复用预览礼盒轮廓与配色变体，不写入 TREATS） */
  const GIFT_BASE_GRID = Object.freeze([
    '..........',
    '..kk..kk..',
    '.krrkkrrk.',
    'kkkkkkkkkk',
    'kbbgbbgbbk',
    'kggggggggk',
    'kbhgbbgbbk',
    'kbbgbbgbbk',
    '.kkkkkkkk.',
    '..........',
  ]);

  const GIFT_ITEMS = Object.freeze({
    cat: freezeAsset({
      id: 'fishOrigami',
      species: 'cat',
      name: '小鱼折纸礼盒',
      palette: { k: '#5A392B', r: '#E87A7A', b: '#FFF7E8', g: '#F6C453', h: '#FFFFFF' },
      grid: GIFT_BASE_GRID,
    }),
    dog: freezeAsset({
      id: 'boneStar',
      species: 'dog',
      name: '骨头星礼盒',
      palette: { k: '#543527', r: '#F4B95A', b: '#FFF7E8', g: '#D89236', h: '#FFFFFF' },
      grid: GIFT_BASE_GRID,
    }),
    redPanda: freezeAsset({
      id: 'bambooCharm',
      species: 'redPanda',
      name: '竹叶幸运签',
      palette: { k: '#4D2F24', r: '#84C668', b: '#F2E5C6', g: '#F6C453', h: '#FFFFFF' },
      grid: GIFT_BASE_GRID,
    }),
    penguin: freezeAsset({
      id: 'snowCrystal',
      species: 'penguin',
      name: '雪晶星礼盒',
      palette: { k: '#384656', r: '#9EC2E0', b: '#E4F2FC', g: '#FFFFFF', h: '#FFFFFF' },
      grid: GIFT_BASE_GRID,
    }),
  });

  const SPECIES_TOY_MAP = Object.freeze({
    cat: 'yarnBall',
    dog: 'bounceBall',
    redPanda: 'bambooBall',
    penguin: 'snowBall',
  });

  function getToyForSpecies(species) {
    const id = SPECIES_TOY_MAP[normalizeSpecies(species)];
    return PLAY_TOYS[id] || PLAY_TOYS.yarnBall;
  }

  function getGiftForSpecies(species) {
    return GIFT_ITEMS[normalizeSpecies(species)] || GIFT_ITEMS.cat;
  }

  function getToy(toyId) {
    if (typeof toyId !== 'string' || !toyId) return null;
    if (Object.prototype.hasOwnProperty.call(PLAY_TOYS, toyId)) return PLAY_TOYS[toyId];
    return null;
  }

  function getEmote(emoteKey) {
    if (typeof emoteKey !== 'string' || !emoteKey) return null;
    if (Object.prototype.hasOwnProperty.call(EMOTE_ICONS, emoteKey)) return EMOTE_ICONS[emoteKey];
    return null;
  }

  function getGiftItem(species) {
    return getGiftForSpecies(species);
  }

  /* ======================================================================
     2. 部位命中区（独立于 pet-pixels 8 字段锚点）
     ====================================================================== */

  function makePartEntry(species) {
    return Object.freeze({
      species: species,
      head: Object.freeze({ xMin: -2, xMax: 26, yMin: -2, yMax: 11 }),
      belly: Object.freeze({ xMin: 6, xMax: 18, yMin: 12, yMax: 18 }),
      tailOrPaw: Object.freeze({
        xMin: -2,
        xMax: 26,
        yMin: 19,
        yMax: 25,
        sideXMax: species === 'penguin' ? -1 : 5,
      }),
    });
  }

  const SPECIES_PARTS = Object.freeze({
    cat: makePartEntry('cat'),
    dog: makePartEntry('dog'),
    redPanda: makePartEntry('redPanda'),
    penguin: makePartEntry('penguin'),
  });

  function getSpeciesParts(species) {
    return SPECIES_PARTS[normalizeSpecies(species)];
  }

  function getPartAt(species, localX, localY) {
    if (!isFiniteNumber(localX) || !isFiniteNumber(localY)) return null;
    const entry = getSpeciesParts(species);
    const x = localX;
    const y = localY;
    if (
      x < entry.head.xMin ||
      x > entry.head.xMax ||
      y < entry.head.yMin ||
      y > entry.tailOrPaw.yMax
    ) {
      return null;
    }
    if (y <= entry.head.yMax) return 'head';
    if (y >= entry.belly.yMin && y <= entry.belly.yMax && x >= entry.belly.xMin && x <= entry.belly.xMax) {
      return 'belly';
    }
    return 'tailOrPaw';
  }

  /* ======================================================================
     3. 亲密解锁元数据（独立冻结，不改 bond-core LEVEL_PERKS）
     ====================================================================== */

  function freezePerkEntry(entry) {
    Object.freeze(entry.actions);
    Object.freeze(entry.companions);
    Object.freeze(entry.tags);
    return Object.freeze(entry);
  }

  const INTIMACY_PERKS = Object.freeze([
    freezePerkEntry({
      levelIndex: 0,
      levelName: '初识',
      actions: Object.freeze(['部位差异轻触（头顶/肚皮/尾巴）', '轻拎起再放下']),
      companions: Object.freeze(['像素表情气泡（爱心/音符/惊奇）']),
      tags: Object.freeze(['🐾 部位差异轻触 & 轻拎放下', '✨ 像素表情气泡']),
    }),
    freezePerkEntry({
      levelIndex: 1,
      levelName: '熟悉',
      actions: Object.freeze(['长按持续撸毛呼噜（Purr）']),
      companions: Object.freeze(['撸毛结束爱心气泡 & 物种撒娇短句']),
      tags: Object.freeze(['🐾 长按撸毛呼噜', '💬 撸毛暖心短句']),
    }),
    freezePerkEntry({
      levelIndex: 2,
      levelName: '亲密',
      actions: Object.freeze(['双击贴贴比心（Nuzzle）', '物种迷你像素玩具']),
      companions: Object.freeze(['丢玩具扑接偶发闪亮星气泡']),
      tags: Object.freeze(['🐾 双击贴贴比心', '🧶 物种专属迷你玩具']),
    }),
    freezePerkEntry({
      levelIndex: 3,
      levelName: '挚友',
      actions: Object.freeze(['主动叼来小礼物 & 幸运纸条（Gift）']),
      companions: Object.freeze(['暖心纸条短句', '书桌专注纪念物']),
      tags: Object.freeze(['🎁 叼来小礼物 & 幸运纸条', '💬 暖心纸条短句']),
    }),
    freezePerkEntry({
      levelIndex: 4,
      levelName: '灵魂伴侣',
      actions: Object.freeze(['久别重逢迎接（Welcome） & 星光超级贴贴']),
      companions: Object.freeze(['金边幸运纸条 & 双倍星心微粒']),
      tags: Object.freeze(['🐾 久别重逢迎接 & 星光贴贴', '✨ 金边幸运纸条 & 星心微粒']),
    }),
  ]);

  function getIntimacyUnlocks(levelIndex) {
    const index = normalizeLevelIndex(levelIndex);
    const base = INTIMACY_PERKS[index];
    return {
      levelIndex: index,
      levelName: base.levelName,
      actions: base.actions.slice(),
      companions: base.companions.slice(),
      tags: base.tags.slice(),
    };
  }

  /* ======================================================================
     4. 物种台词、纸条、提示文案（追加在 pet-play，不改 pet-core 既有场景）
     ====================================================================== */

  const PLAY_LINES = Object.freeze({
    cat: Object.freeze({
      head: Object.freeze(['呼噜呼噜，摸头顶最舒服喵~', '再多摸两下，我会更乖的喵！']),
      belly: Object.freeze(['呀！肚皮很痒的啦，别挠啦喵~', '呜哇…软乎乎的肚皮只给你戳！']),
      tail: Object.freeze(['尾巴尖被发现了，摇给你看喵~', '咻咻，尾巴在帮你打节拍喵！']),
      purr: Object.freeze(['呼噜呼噜…暖呼呼的手真好蹭喵~', '踩奶模式启动，今天也要开心喵~']),
      nuzzle: Object.freeze(['蹭蹭脸颊，贴贴充电 100% 喵！', '最喜欢和你贴贴啦喵~']),
      lift: Object.freeze(['喵呜？！飞高高啦，别松手太快呀！']),
      land: Object.freeze(['噗通！稳稳落地，肉垫很弹的喵~']),
      toy: Object.freeze(['毛线球滚过来啦！看我飞扑拦截喵！']),
      gift: Object.freeze(['给你叼来一只小幸运礼盒，点它拆开喵~']),
      welcome: Object.freeze(['你回来啦！一直在桌角等你一起开启番茄钟喵！']),
      groom: Object.freeze(['先舔舔爪子洗个小脸，保持精致喵~']),
      wag: Object.freeze(['翘起小尾巴，心情像奶油一样甜喵~']),
      pounce: Object.freeze(['窗边有颗小光点！瞄准——扑！']),
      doze: Object.freeze(['呼…午后晒着太阳，有点困困的喵…']),
      focusBlock: Object.freeze(['嘘…专注中呢，我乖乖看书陪你，休息再玩喵~']),
      sleepBlock: Object.freeze(['呼呼…正在香甜补觉，轻点儿呀喵…']),
      giftCooldown: Object.freeze(['小礼物还在准备中，等一会儿再给你叼来呀喵~']),
      fortuneOpen: Object.freeze(['拆开小礼物啦！愿这张幸运纸条给你好心情~']),
      fortunes: Object.freeze([
        '幸运纸条：今天适合慢慢来，每完成 25 分钟都超厉害！',
        '幸运纸条：记得喝一口温水，揉揉肩膀再继续喵~',
      ]),
    }),
    dog: Object.freeze({
      head: Object.freeze(['嘿嘿！揉揉脑袋最有干劲汪！', '再摸一下，尾巴就要转成风车啦！']),
      belly: Object.freeze(['哈哈好痒！要笑得在书桌上打滚啦汪！', '肚皮软绵绵的，只给你摸汪~']),
      tail: Object.freeze(['哒哒哒！大尾巴给你摇出小旋风汪！']),
      purr: Object.freeze(['眯眯眼揉耳朵…幸福得快融化啦汪~']),
      nuzzle: Object.freeze(['汪呜！贴贴脸颊，元气满满传给你！']),
      lift: Object.freeze(['嗷呜！四脚离地飞起来啦汪！']),
      land: Object.freeze(['咚！稳稳着陆，随时待命汪！']),
      toy: Object.freeze(['是弹力小骨球！冲呀，接住它汪！']),
      gift: Object.freeze(['汪！我给你叼来了小礼物，快点开看看！']),
      welcome: Object.freeze(['欢迎回来！飞奔迎接我最喜欢的拍档汪！']),
      groom: Object.freeze(['挠挠软耳朵，整理好心情陪你汪~']),
      wag: Object.freeze(['哒哒哒晃尾巴，今天也是好天气汪！']),
      pounce: Object.freeze(['发现一颗调皮的小光斑！看我一跃而起！']),
      doze: Object.freeze(['唔…趴一会儿，耳朵也要打个盹汪…']),
      focusBlock: Object.freeze(['专注时间到！我乖乖伏案陪你冲刺汪~']),
      sleepBlock: Object.freeze(['呼噜噜…正在长休充电，等醒来再抛球汪…']),
      giftCooldown: Object.freeze(['礼物还在准备中，再等我一会儿汪！']),
      fortuneOpen: Object.freeze(['拆开小礼物啦！愿这张幸运纸条给你好心情~']),
      fortunes: Object.freeze([
        '幸运纸条：一步一步往前跑，终点就在前方等你汪！',
        '幸运纸条：今天的你也很认真，奖励自己一个大大的拥抱！',
      ]),
    }),
    redPanda: Object.freeze({
      head: Object.freeze(['揉揉圆耳朵，开心到想举双爪啦~', '毛茸茸的脑袋给你充充电~']),
      belly: Object.freeze(['咿呀！戳到圆滚滚的小肚皮啦~', '好痒好痒，快藏进大尾巴里！']),
      tail: Object.freeze(['蓬松大条纹尾巴给你摸摸看~']),
      purr: Object.freeze(['抱住大尾巴蹭蹭手心，软糯又安心~']),
      nuzzle: Object.freeze(['脸颊贴贴！像刚出炉的奶油面包一样暖~']),
      lift: Object.freeze(['哇呀！悬空晃脚脚啦，轻一点放我下来~']),
      land: Object.freeze(['噗叽~ 像小团子一样弹回来啦！']),
      toy: Object.freeze(['迷你竹笋球滚来啦！滚滚去追它~']),
      gift: Object.freeze(['把藏好的幸运小礼盒送给你，点它打开呀~']),
      welcome: Object.freeze(['好久不见！高举双爪跑来迎接你回来啦~']),
      groom: Object.freeze(['双爪搓搓白脸颊，做一只香喷喷的小熊猫~']),
      wag: Object.freeze(['抱爪摇摇摆摆，大尾巴也跟着晃~']),
      pounce: Object.freeze(['盯住那个闪亮光点！轻轻一扑~']),
      doze: Object.freeze(['抱着大尾巴打个小盹…呼…']),
      focusBlock: Object.freeze(['专注期我安静看书不打扰，歇息时再一起玩~']),
      sleepBlock: Object.freeze(['抱紧大尾巴午睡中…嘘，稍后再玩哦…']),
      giftCooldown: Object.freeze(['幸运礼盒还在路上，稍等一下下呀~']),
      fortuneOpen: Object.freeze(['拆开小礼物啦！愿这张幸运纸条给你好心情~']),
      fortunes: Object.freeze([
        '幸运纸条：慢一点也没关系，像啃脆竹笋一样享受当下~',
        '幸运纸条：累了就伸个大懒腰，小熊猫一直在桌角陪你！',
      ]),
    }),
    penguin: Object.freeze({
      head: Object.freeze(['拍拍圆圆小脑袋，冰爽治愈加满！', '咕啾~ 被摸头心情像融化的奶油~']),
      belly: Object.freeze(['哎呀！雪白肚皮被戳到啦，好痒啾~']),
      tail: Object.freeze(['啪嗒啪嗒拍翅膀，给你演奏小节拍！']),
      purr: Object.freeze(['闭眼贴贴小翅膀，暖暖的好舒服啾~']),
      nuzzle: Object.freeze(['额头贴贴！冰凉小喙送你一颗小心心~']),
      lift: Object.freeze(['啾呜？！小脚蹼悬空划水啦！']),
      land: Object.freeze(['啪嗒！圆润企鹅稳稳回桌！']),
      toy: Object.freeze(['滚滚小雪球！滑步追击，啪地拍飞它！']),
      gift: Object.freeze(['从冰屋叼来一颗小礼盒，点它拆开看看啾~']),
      welcome: Object.freeze(['欢迎归队！摇摆加速跑来给你一个超级贴贴！']),
      groom: Object.freeze(['低头理理雪白领羽，保持整整齐齐啾~']),
      wag: Object.freeze(['左右摇摆晃小步，翅膀啪嗒啪嗒~']),
      pounce: Object.freeze(['抓住那朵飘落的小雪花！咻——']),
      doze: Object.freeze(['缩着小脖子打盹…呼噜…']),
      focusBlock: Object.freeze(['戴上珊瑚耳机进入专注模式，安静陪你啾~']),
      sleepBlock: Object.freeze(['缩起脖子补觉中…长休醒来再滚雪球啾…']),
      giftCooldown: Object.freeze(['小礼盒还在冰屋里准备，再等我一下啾~']),
      fortuneOpen: Object.freeze(['拆开小礼物啦！愿这张幸运纸条给你好心情~']),
      fortunes: Object.freeze([
        '幸运纸条：稳稳迈出每一小步，小企鹅为你鼓掌啾！',
        '幸运纸条：记得远眺放松眼睛，祝你今天顺顺利利！',
      ]),
    }),
  });

  const PLAY_HINTS = Object.freeze({
    purr: '升到 Lv.2 熟悉 就能长按给我撸毛呼噜啦~',
    nuzzle: '升到 Lv.3 亲密 就能双击贴贴比心啦~',
    toy: '升到 Lv.3 亲密 就能在书桌丢专属玩具一起玩啦~',
    gift: '升到 Lv.4 挚友 后，我会偷偷给你叼来小礼物哦~',
    welcome: '升到 Lv.5 灵魂伴侣 就能体验久别重逢奔跑迎接啦~',
    lift: '按住小宠拖一拖，就能轻轻拎起来晃腿啦~',
  });

  function pickPlayLine(speciesId, key, index) {
    const sp = isValidSpecies(speciesId) ? speciesId : 'cat';
    const lines = PLAY_LINES[sp][key];
    if (!Array.isArray(lines) || lines.length === 0) return '';
    let safeIndex = 0;
    if (typeof index === 'number' && isFinite(index)) {
      safeIndex = Math.abs(Math.trunc(index));
    }
    return lines[safeIndex % lines.length];
  }

  function pickFortune(speciesId, index) {
    return pickPlayLine(speciesId, 'fortunes', index);
  }

  function getUnlockHint(feature) {
    return typeof feature === 'string' && PLAY_HINTS[feature] ? PLAY_HINTS[feature] : '';
  }

  /* ======================================================================
     5. 物种性格权重 × 时段微调节（纯函数）
     ====================================================================== */

  const SPECIES_BASE_WEIGHTS = Object.freeze({
    cat: Object.freeze({ groom: 0.34, wag: 0.14, pounce: 0.24, doze: 0.28 }),
    dog: Object.freeze({ groom: 0.18, wag: 0.38, pounce: 0.26, doze: 0.18 }),
    redPanda: Object.freeze({ groom: 0.32, wag: 0.28, pounce: 0.16, doze: 0.24 }),
    penguin: Object.freeze({ groom: 0.3, wag: 0.34, pounce: 0.14, doze: 0.22 }),
  });

  const AFTERNOON_MULTIPLIERS = Object.freeze({
    cat: Object.freeze({ doze: 1.6, groom: 1.2 }),
    dog: Object.freeze({ doze: 1.2 }),
    redPanda: Object.freeze({ doze: 1.5 }),
    penguin: Object.freeze({ doze: 1.4 }),
  });

  const AMBIENT_TYPES = Object.freeze(['groom', 'wag', 'pounce', 'doze']);

  function normalizeWeights(raw) {
    let total = 0;
    AMBIENT_TYPES.forEach(function (key) {
      total += raw[key] || 0;
    });
    if (!(total > 0)) {
      return { groom: 0.34, wag: 0.14, pounce: 0.24, doze: 0.28 };
    }
    const out = {};
    AMBIENT_TYPES.forEach(function (key) {
      out[key] = Math.round(((raw[key] || 0) / total) * 10000) / 10000;
    });
    return out;
  }

  function getSpeciesAmbientWeights(speciesId, levelIndex, hourBucket) {
    const sp = normalizeSpecies(speciesId);
    const level = normalizeLevelIndex(levelIndex);
    const hour = normalizeHourBucket(hourBucket);
    const base = SPECIES_BASE_WEIGHTS[sp];
    const raw = {
      groom: base.groom,
      wag: base.wag,
      pounce: level >= 1 ? base.pounce : 0,
      doze: base.doze,
    };
    if (hour === 2) {
      const mult = AFTERNOON_MULTIPLIERS[sp];
      Object.keys(mult).forEach(function (key) {
        raw[key] *= mult[key];
      });
    } else if (hour === 3) {
      raw.doze *= 1.3;
      raw.pounce *= 0.75;
    } else if (hour === 0) {
      raw.groom *= 1.1;
      raw.wag *= 1.1;
    } else {
      raw.pounce *= 1.1;
    }
    return normalizeWeights(raw);
  }

  function pickAmbientType(speciesId, levelIndex, hourBucket, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const weights = getSpeciesAmbientWeights(speciesId, levelIndex, hourBucket);
    const raw = rand();
    const roll = clamp(isFiniteNumber(raw) ? raw : 0, 0, 0.999999);
    let acc = 0;
    for (let i = 0; i < AMBIENT_TYPES.length; i += 1) {
      const key = AMBIENT_TYPES[i];
      acc += weights[key] || 0;
      if (roll < acc) return key;
    }
    return AMBIENT_TYPES[AMBIENT_TYPES.length - 1];
  }

  /* ======================================================================
     6. 专注纪念物（只读 focusCompletedCount，纯阈值映射）
     ====================================================================== */

  const MEMENTO_THRESHOLDS = Object.freeze([1, 5, 10, 25]);

  function normalizeFocusCount(value) {
    if (typeof value !== 'number' || !isFinite(value)) return 0;
    return Math.max(0, Math.floor(value));
  }

  function getMementoTier(focusCount) {
    const count = normalizeFocusCount(focusCount);
    let tier = 0;
    for (let i = 0; i < MEMENTO_THRESHOLDS.length; i += 1) {
      if (count >= MEMENTO_THRESHOLDS[i]) tier = i + 1;
    }
    return tier;
  }

  function getMementos(focusCount) {
    const count = normalizeFocusCount(focusCount);
    return Object.freeze(
      MEMENTO_THRESHOLDS.map(function (threshold, index) {
        return Object.freeze({
          index: index,
          threshold: threshold,
          unlocked: count >= threshold,
        });
      })
    );
  }

  /* ======================================================================
     7. 纯音/表情/姿势辅助
     ====================================================================== */

  function getReducedPose(type) {
    if (type === 'purr') return 'purr1';
    if (type === 'nuzzle') return 'nuzzle1';
    if (type === 'groom') return 'groom1';
    if (type === 'wag') return 'wag1';
    if (type === 'pounce') return 'pounce1';
    if (type === 'doze') return 'sleep1';
    if (type === 'stretch') return 'stretch1';
    if (type === 'tickle') return 'petHappy';
    if (type === 'landSquish') return 'petSquish';
    if (type === 'welcome') return 'nuzzle1';
    if (type === 'celebrate') return 'celebrate2';
    if (type === 'pet') return 'petHappy';
    return 'petHappy';
  }

  function getReactionPose(type, elapsed, opts) {
    const o = opts || {};
    const t = typeof elapsed === 'number' && isFinite(elapsed) ? Math.max(0, elapsed) : 0;
    if (o.reducedMotion) {
      return { pose: getReducedPose(type), y: PET_GROUND_Y };
    }
    if (type === 'pet') {
      if (t < 0.16) return { pose: 'petSquish', y: PET_GROUND_Y };
      if (t < 0.46) return { pose: 'petHappy', y: PET_GROUND_Y - 2 };
      return { pose: 'petHappy', y: PET_GROUND_Y };
    }
    if (type === 'tickle') {
      if (t < 0.22) return { pose: 'petSquish', y: PET_GROUND_Y };
      if (t < 0.56) return { pose: 'petHappy', y: PET_GROUND_Y - 2 };
      return { pose: 'petHappy', y: PET_GROUND_Y };
    }
    if (type === 'wag') {
      return { pose: Math.floor(t * 5.2) % 2 === 0 ? 'wag1' : 'wag2', y: PET_GROUND_Y };
    }
    if (type === 'nuzzle') {
      return { pose: Math.floor(t * 4.2) % 2 === 0 ? 'nuzzle1' : 'nuzzle2', y: PET_GROUND_Y };
    }
    if (type === 'purr') {
      return { pose: Math.floor(t * 3.8) % 2 === 0 ? 'purr1' : 'purr2', y: PET_GROUND_Y };
    }
    if (type === 'landSquish') {
      return { pose: t < 0.14 ? 'petSquish' : 'stand', y: PET_GROUND_Y };
    }
    if (type === 'celebrate') {
      const beat = Math.floor(t * 4.5) % 2 === 0;
      return { pose: beat ? 'celebrate1' : 'celebrate2', y: beat ? PET_GROUND_Y - 3 : PET_GROUND_Y - 1 };
    }
    if (type === 'welcome') {
      if (t < 1.3) {
        return { pose: Math.floor(t * 4.5) % 2 === 0 ? 'nuzzle1' : 'nuzzle2', y: PET_GROUND_Y };
      }
      return { pose: 'heartPose', y: PET_GROUND_Y - 2 };
    }
    if (type === 'giftOpen') {
      const beat = Math.floor(t * 4.5) % 2 === 0;
      return { pose: beat ? 'celebrate1' : 'celebrate2', y: beat ? PET_GROUND_Y - 2 : PET_GROUND_Y };
    }
    return { pose: getReducedPose(type), y: PET_GROUND_Y };
  }

  function getAmbientPose(type, elapsed) {
    const t = typeof elapsed === 'number' && isFinite(elapsed) ? Math.max(0, elapsed) : 0;
    if (type === 'groom') {
      return { pose: Math.floor(t * 3.0) % 2 === 0 ? 'groom1' : 'groom2', y: PET_GROUND_Y };
    }
    if (type === 'wag') {
      return { pose: Math.floor(t * 4.5) % 2 === 0 ? 'wag1' : 'wag2', y: PET_GROUND_Y };
    }
    if (type === 'pounce') {
      if (t < 0.55) return { pose: 'pounce1', y: PET_GROUND_Y };
      if (t < 0.95) return { pose: 'pounce2', y: PET_GROUND_Y - 3 };
      return { pose: 'petHappy', y: PET_GROUND_Y };
    }
    if (type === 'stretch') {
      if (t < 0.6) return { pose: 'stretch1', y: PET_GROUND_Y };
      if (t < 1.2) return { pose: 'stretch2', y: PET_GROUND_Y };
      return { pose: 'yawn', y: PET_GROUND_Y };
    }
    if (type === 'doze') {
      return { pose: Math.floor(t * 1.2) % 2 === 0 ? 'sleep1' : 'sleep2', y: PET_GROUND_Y };
    }
    return { pose: 'sit', y: PET_GROUND_Y };
  }

  function drawPixelGrid(ctx, grid, ox, oy, palette) {
    if (!ctx || typeof ctx.fillRect !== 'function' || !grid || !palette) return false;
    for (let r = 0; r < grid.length; r += 1) {
      const line = grid[r];
      for (let c = 0; c < line.length; c += 1) {
        const ch = line[c];
        if (ch === '.' || !palette[ch]) continue;
        ctx.fillStyle = palette[ch];
        ctx.fillRect(ox + c, oy + r, 1, 1);
      }
    }
    return true;
  }

  function drawEmoteBubble(ctx, emote, petX, petY, offset, logicalWidth, opts) {
    if (!ctx || typeof ctx.fillRect !== 'function' || !emote) return false;
    const icon = getEmote(emote.key);
    if (!icon) return false;
    const o = opts || {};
    const width = isFiniteNumber(logicalWidth) ? logicalWidth : 120;
    const time = isFiniteNumber(o.time) ? o.time : 0;
    const bob = o.reducedMotion ? 0 : Math.floor(time * 4) % 2 === 0 ? 0 : -1;
    const px = isFiniteNumber(petX) ? petX : 0;
    const py = isFiniteNumber(petY) ? petY : 0;
    const off = isFiniteNumber(offset) ? offset : 0;
    let bx = Math.round(px) + off + 18;
    if (bx + 15 > width - 2) bx = Math.round(px) + off - 13;
    const by = Math.max(1, Math.round(py) - 4 + bob);

    ctx.fillStyle = '#5A392B';
    ctx.fillRect(bx + 1, by, 12, 1);
    ctx.fillRect(bx + 1, by + 12, 12, 1);
    ctx.fillRect(bx, by + 1, 1, 11);
    ctx.fillRect(bx + 13, by + 1, 1, 11);
    ctx.fillStyle = '#FFFDF8';
    ctx.fillRect(bx + 1, by + 1, 12, 11);
    ctx.fillStyle = '#5A392B';
    ctx.fillRect(bx + 2, by + 13, 2, 1);
    ctx.fillStyle = '#FFFDF8';
    ctx.fillRect(bx + 3, by + 12, 1, 1);
    drawPixelGrid(ctx, icon.grid, bx + 2, by + 2, icon.palette);
    return true;
  }

  /* ======================================================================
     8. 纯逻辑状态机：play 状态 / 手势 / 玩具 / 礼物 / 待机
     ====================================================================== */

  function createPlayState(opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const stageWidth = isFiniteNumber(o.stageWidth) && o.stageWidth >= 88 ? Math.round(o.stageWidth) : 120;
    const minX = 14;
    const maxX = Math.max(minX + 12, stageWidth - 38);
    return {
      schemaVersion: PLAY_SCHEMA_VERSION,
      species: normalizeSpecies(o.species),
      mode: MODES.indexOf(o.mode) !== -1 ? o.mode : 'focus',
      status: STATUSES.indexOf(o.status) !== -1 ? o.status : 'idle',
      levelIndex: normalizeLevelIndex(o.levelIndex),
      reducedMotion: Boolean(o.reducedMotion),
      hourBucket: normalizeHourBucket(o.hourBucket),
      stageWidth: stageWidth,
      minX: minX,
      maxX: maxX,
      focusCount: normalizeFocusCount(o.focusCount),
      time: 0,
      emote: null,
      ambient: null,
      ambientTimer: AMBIENT_INITIAL,
      hoverLook: null,
      toy: null,
      gift: null,
      purr: null,
      reaction: null,
      lifted: false,
      dropping: false,
      dropVy: 0,
      liftX: 0,
      liftY: PET_GROUND_Y,
      giftTimer: GIFT_IDLE_SECONDS,
      lastGiftTime: -GIFT_COOLDOWN_MS / 1000,
      fortuneIdx: 0,
      lastGiftOpenedAt: 0,
      overlayPose: null,
      overlayY: null,
      overlayActive: false,
      gesture: createPointerState(),
    };
  }

  function syncPlayContext(play, opts) {
    if (!play || typeof play !== 'object') return play;
    const o = opts && typeof opts === 'object' ? opts : {};
    if (o.species && isValidSpecies(o.species)) play.species = o.species;
    if (o.mode && MODES.indexOf(o.mode) !== -1) play.mode = o.mode;
    if (o.status && STATUSES.indexOf(o.status) !== -1) play.status = o.status;
    if (typeof o.levelIndex === 'number') play.levelIndex = normalizeLevelIndex(o.levelIndex);
    if (typeof o.reducedMotion === 'boolean') play.reducedMotion = o.reducedMotion;
    if (typeof o.hourBucket === 'number') play.hourBucket = normalizeHourBucket(o.hourBucket);
    if (typeof o.focusCount === 'number') play.focusCount = normalizeFocusCount(o.focusCount);
    if (typeof o.stageWidth === 'number' && isFinite(o.stageWidth) && o.stageWidth >= 88) {
      play.stageWidth = Math.max(88, Math.min(180, Math.round(o.stageWidth)));
      play.minX = 14;
      play.maxX = Math.max(play.minX + 12, play.stageWidth - 38);
    }
    return play;
  }

  function isFocusRestrainedPlay(play) {
    return !!play && play.mode === 'focus' && play.status === 'running';
  }

  function isLongBreakPlay(play) {
    return !!play && play.mode === 'longBreak';
  }

  function setEmote(play, key, duration) {
    if (!play || !getEmote(key)) return;
    const d = isFiniteNumber(duration) && duration > 0 ? duration : 1.45;
    play.emote = { key: key, left: d, duration: d };
  }

  function spawnPlayParticles(stage, kind, count, x, y, color, rng) {
    if (!stage || !Array.isArray(stage.particles)) return 0;
    const rand = typeof rng === 'function' ? rng : Math.random;
    let added = 0;
    const n = Math.max(0, Math.min(20, Math.floor(isFiniteNumber(count) ? count : 0)));
    for (let i = 0; i < n; i += 1) {
      if (stage.particles.length >= PARTICLE_LIMIT) stage.particles.shift();
      const life = kind === 'dust' ? 0.45 + rand() * 0.2 : 0.75 + rand() * 0.45;
      stage.particles.push({
        x: x + (rand() - 0.5) * 14,
        y: y + (rand() - 0.5) * 6,
        vx: (rand() - 0.5) * 18,
        vy: kind === 'zzz' ? -7 : -(12 + rand() * 16),
        life: life,
        kind: kind,
        color: color || '#E86161',
      });
      added += 1;
    }
    if (stage.particles.length > PARTICLE_LIMIT) {
      stage.particles.splice(0, stage.particles.length - PARTICLE_LIMIT);
    }
    return added;
  }

  function holdStage(stage) {
    if (!stage) return;
    stage.subState = 'sit';
    stage.subTimer = Math.max(isFiniteNumber(stage.subTimer) ? stage.subTimer : 0, 999);
    stage.microPose = null;
    stage.microLeft = 0;
    stage.focusStayTimer = 0;
    stage.targetX = null;
  }

  function releaseStage(stage, rng) {
    if (!stage) return;
    const rand = typeof rng === 'function' ? rng : Math.random;
    if (stage.ambientAction === 'idle' || typeof stage.ambientAction === 'undefined') {
      stage.subState = 'sit';
      stage.subTimer = 1.8 + rand() * 1.2;
    }
  }

  function resetOverlay(play) {
    play.overlayPose = null;
    play.overlayY = null;
    play.overlayActive = false;
  }

  function setOverlay(play, stage, pose, y) {
    stage.pose = pose;
    stage.y = y;
    play.overlayPose = pose;
    play.overlayY = y;
    play.overlayActive = true;
  }

  function clearPlayEntities(play, stage, events) {
    if (play.toy) {
      play.toy = null;
      if (events) events.push({ type: 'toyPutAway' });
    }
    if (play.gift) {
      play.gift = null;
      if (events) events.push({ type: 'giftPutAway' });
    }
    play.purr = null;
    play.ambient = null;
    play.hoverLook = null;
    play.reaction = null;
    play.lifted = false;
    play.dropping = false;
    play.dropVy = 0;
    resetOverlay(play);
    if (stage) {
      stage.y = PET_GROUND_Y;
      releaseStage(stage);
    }
  }

  function safeDrop(play, stage, events, rng) {
    if (!play) return;
    const wasLifted = play.lifted || play.dropping;
    play.lifted = false;
    play.dropping = false;
    play.dropVy = 0;
    if (stage) {
      stage.y = PET_GROUND_Y;
      if (wasLifted) stage.pose = 'petSquish';
    }
    if (wasLifted && play.reaction == null) {
      play.reaction = { type: 'landSquish', left: 0.24, duration: 0.24 };
    }
    if (wasLifted && events) events.push({ type: 'playStateReset' });
    resetOverlay(play);
    if (stage) releaseStage(stage, rng);
  }

  function findNextGiftTime(play) {
    return play.lastGiftTime + GIFT_COOLDOWN_MS / 1000;
  }

  function canStartGift(play) {
    if (!play) return false;
    if (play.levelIndex < 3) return false;
    if (isFocusRestrainedPlay(play) || isLongBreakPlay(play)) return false;
    if (play.toy || play.gift || play.lifted || play.dropping || (play.purr && play.purr.active)) return false;
    if (play.reaction && play.reaction.type !== 'pet') return false;
    return play.time + 1e-9 >= findNextGiftTime(play) || play.lastGiftTime < 0;
  }

  function startGiftDelivery(play, stage, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const events = [];
    if (!play || !stage) return { ok: false, reason: 'invalid', events: events };
    if (isFocusRestrainedPlay(play)) {
      events.push({ type: 'blocked', reason: 'focus' });
      return { ok: false, reason: 'focus', events: events };
    }
    if (isLongBreakPlay(play)) {
      events.push({ type: 'blocked', reason: 'longBreak' });
      return { ok: false, reason: 'longBreak', events: events };
    }
    if (play.levelIndex < 3) {
      events.push({ type: 'blocked', reason: 'level', feature: 'gift' });
      return { ok: false, reason: 'level', events: events };
    }
    if (play.gift) return { ok: false, reason: 'active', events: events };
    if (!canStartGift(play)) {
      events.push({ type: 'giftCooldown' });
      return { ok: false, reason: 'cooldown', events: events };
    }
    play.toy = null;
    play.reaction = null;
    play.ambient = null;
    play.lastGiftTime = play.time;
    play.giftTimer = GIFT_IDLE_SECONDS;
    const edgeX = stage.x > play.stageWidth * 0.5 ? play.minX : play.maxX;
    const dropX = Math.round(play.stageWidth * 0.5) - 6;
    if (play.reducedMotion) {
      play.gift = {
        phase: 'placed',
        edgeX: edgeX,
        dropX: dropX,
        x: Math.min(play.maxX + 6, stage.x + 20),
        y: DESK_TOP_Y - 8,
        ttl: GIFT_TTL,
      };
      setEmote(play, 'gift', 2.0);
      events.push({ type: 'sound', variant: 'gift' });
      events.push({ type: 'speech', key: 'gift' });
      events.push({ type: 'fortuneReady' });
      return { ok: true, reason: 'ok', placed: true, events: events };
    }
    play.gift = {
      phase: 'fetch',
      edgeX: edgeX,
      dropX: dropX,
      x: edgeX,
      y: DESK_TOP_Y - 8,
      ttl: GIFT_TTL,
    };
    holdStage(stage);
    if (o.auto) events.push({ type: 'giftAuto' });
    return { ok: true, reason: 'ok', placed: false, events: events };
  }

  function openGiftOnDesk(play, stage, opts) {
    const events = [];
    if (!play || !play.gift || play.gift.phase !== 'placed') {
      return { ok: false, reason: 'no-gift', events: events };
    }
    const gx = play.gift.x + 5;
    const gy = play.gift.y;
    play.gift = null;
    play.lastGiftOpenedAt = play.time;
    play.giftTimer = GIFT_IDLE_SECONDS;
    const fortune = pickFortune(play.species, play.fortuneIdx);
    play.fortuneIdx += 1;
    play.reaction = { type: 'celebrate', left: 1.2, duration: 1.2 };
    if (!play.reducedMotion) {
      spawnPlayParticles(stage, 'star', 6, gx, gy, '#F6C453', opts && opts.rng);
      spawnPlayParticles(stage, 'heart', 3, stage.x + 12, stage.y + 4, '#E86161', opts && opts.rng);
    }
    setEmote(play, 'star', 1.8);
    events.push({ type: 'sound', variant: 'gift' });
    events.push({ type: 'speech', key: 'fortuneOpen' });
    events.push({ type: 'fortune', text: fortune });
    return { ok: true, reason: 'ok', fortune: fortune, events: events };
  }

  function startPurr(play, stage, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const events = [];
    if (!play || !stage) return { ok: false, reason: 'invalid', events: events };
    if (isFocusRestrainedPlay(play)) {
      events.push({ type: 'blocked', reason: 'focus' });
      return { ok: false, reason: 'focus', events: events };
    }
    if (isLongBreakPlay(play)) {
      events.push({ type: 'blocked', reason: 'longBreak' });
      return { ok: false, reason: 'longBreak', events: events };
    }
    if (play.levelIndex < 1) {
      events.push({ type: 'blocked', reason: 'level', feature: 'purr' });
      return { ok: false, reason: 'level', events: events };
    }
    play.toy = null;
    play.gift = null;
    play.ambient = null;
    play.hoverLook = null;
    play.reaction = null;
    const autoDuration = isFiniteNumber(o.autoDuration) && o.autoDuration > 0
      ? Math.min(PURR_MAX_SECONDS, o.autoDuration)
      : 0;
    play.purr = {
      active: true,
      time: 0,
      heartTick: 0,
      autoDuration: autoDuration,
    };
    holdStage(stage);
    if (stage) {
      stage.y = PET_GROUND_Y;
      stage.pose = play.reducedMotion ? 'purr1' : 'purr1';
      play.overlayPose = stage.pose;
      play.overlayY = stage.y;
      play.overlayActive = true;
    }
    if (!play.reducedMotion) {
      spawnPlayParticles(stage, 'heart', 2, stage.x + 12, stage.y + 5, '#E86161', o.rng);
    }
    setEmote(play, 'heart', 1.6);
    events.push({ type: 'sound', variant: 'purr' });
    events.push({ type: 'speech', key: 'purr' });
    return { ok: true, reason: 'ok', events: events };
  }

  function endPurr(play, stage, opts) {
    const events = [];
    if (!play || !play.purr) return events;
    play.purr = null;
    play.reaction = { type: 'pet', left: 0.45, duration: 0.45 };
    if (!play.reducedMotion && stage) {
      spawnPlayParticles(stage, 'bigHeart', 2, stage.x + 12, stage.y + 3, '#E86161', opts && opts.rng);
    }
    setEmote(play, 'heart', 1.2);
    events.push({ type: 'purrEnd' });
    return events;
  }

  function startNuzzle(play, stage, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const events = [];
    if (!play || !stage) return { ok: false, reason: 'invalid', events: events };
    if (isFocusRestrainedPlay(play)) {
      events.push({ type: 'blocked', reason: 'focus' });
      return { ok: false, reason: 'focus', events: events };
    }
    if (isLongBreakPlay(play)) {
      events.push({ type: 'blocked', reason: 'longBreak' });
      return { ok: false, reason: 'longBreak', events: events };
    }
    if (play.levelIndex < 2) {
      events.push({ type: 'blocked', reason: 'level', feature: 'nuzzle' });
      return { ok: false, reason: 'level', events: events };
    }
    play.toy = null;
    play.gift = null;
    play.ambient = null;
    play.hoverLook = null;
    play.purr = null;
    play.lifted = false;
    play.dropping = false;
    play.reaction = { type: 'nuzzle', left: 1.35, duration: 1.35 };
    holdStage(stage);
    if (!play.reducedMotion) {
      spawnPlayParticles(stage, 'bigHeart', 3, stage.x + 12, stage.y + 4, '#E86161', o.rng);
      if (play.levelIndex >= 4) {
        spawnPlayParticles(stage, 'star', 4, stage.x + 12, stage.y + 3, '#F6C453', o.rng);
      }
    }
    setEmote(play, 'heart', 1.5);
    events.push({ type: 'sound', variant: 'nuzzle' });
    events.push({ type: 'speech', key: 'nuzzle' });
    events.push({ type: 'nuzzle' });
    return { ok: true, reason: 'ok', events: events };
  }

  function startTickle(play, stage, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const events = [];
    if (!play || !stage) return { ok: false, reason: 'invalid', events: events };
    if (isFocusRestrainedPlay(play)) {
      events.push({ type: 'blocked', reason: 'focus' });
      return { ok: false, reason: 'focus', events: events };
    }
    if (isLongBreakPlay(play)) {
      events.push({ type: 'blocked', reason: 'longBreak' });
      return { ok: false, reason: 'longBreak', events: events };
    }
    play.ambient = null;
    play.purr = null;
    play.reaction = { type: 'tickle', left: 0.95, duration: 0.95 };
    holdStage(stage);
    if (!play.reducedMotion) {
      spawnPlayParticles(stage, 'heart', 2, stage.x + 12, stage.y + 8, '#F4979C', o.rng);
    }
    setEmote(play, 'blush', 1.4);
    events.push({ type: 'sound', variant: 'pet', combo: 2 });
    events.push({ type: 'speech', key: 'belly' });
    events.push({ type: 'part', part: 'belly' });
    return { ok: true, reason: 'ok', events: events };
  }

  function startWagReaction(play, stage, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const events = [];
    if (!play || !stage) return { ok: false, reason: 'invalid', events: events };
    if (isFocusRestrainedPlay(play)) {
      events.push({ type: 'blocked', reason: 'focus' });
      return { ok: false, reason: 'focus', events: events };
    }
    if (isLongBreakPlay(play)) {
      events.push({ type: 'blocked', reason: 'longBreak' });
      return { ok: false, reason: 'longBreak', events: events };
    }
    play.ambient = null;
    play.purr = null;
    play.reaction = { type: 'wag', left: 1.15, duration: 1.15 };
    holdStage(stage);
    if (!play.reducedMotion) {
      spawnPlayParticles(stage, 'note', 2, stage.x + 6, stage.y + 10, '#E87B5A', o.rng);
    }
    setEmote(play, 'note', 1.3);
    events.push({ type: 'sound', variant: 'pet', combo: 1 });
    events.push({ type: 'speech', key: 'tail' });
    events.push({ type: 'part', part: 'tailOrPaw' });
    return { ok: true, reason: 'ok', events: events };
  }

  function startWelcome(play, stage, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const events = [];
    if (!play || !stage) return { ok: false, reason: 'invalid', events: events };
    if (isFocusRestrainedPlay(play)) {
      events.push({ type: 'blocked', reason: 'focus' });
      return { ok: false, reason: 'focus', events: events };
    }
    if (isLongBreakPlay(play)) {
      events.push({ type: 'blocked', reason: 'longBreak' });
      return { ok: false, reason: 'longBreak', events: events };
    }
    if (play.levelIndex < 4) {
      events.push({ type: 'blocked', reason: 'level', feature: 'welcome' });
      return { ok: false, reason: 'level', events: events };
    }
    play.toy = null;
    play.gift = null;
    play.ambient = null;
    play.purr = null;
    if (!play.reducedMotion) {
      stage.x = play.minX;
      stage.facing = 1;
    }
    play.reaction = { type: 'welcome', left: 1.7, duration: 1.7 };
    holdStage(stage);
    if (!play.reducedMotion) {
      spawnPlayParticles(stage, 'star', 6, stage.x + 12, stage.y + 6, '#F6C453', o.rng);
      spawnPlayParticles(stage, 'bigHeart', 3, stage.x + 12, stage.y + 4, '#E86161', o.rng);
    }
    setEmote(play, 'heart', 1.8);
    events.push({ type: 'sound', variant: 'welcome' });
    events.push({ type: 'speech', key: 'welcome' });
    return { ok: true, reason: 'ok', events: events };
  }

  function throwToy(play, stage, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const events = [];
    if (!play || !stage) return { ok: false, reason: 'invalid', events: events };
    if (isFocusRestrainedPlay(play)) {
      events.push({ type: 'blocked', reason: 'focus' });
      return { ok: false, reason: 'focus', events: events };
    }
    if (isLongBreakPlay(play)) {
      events.push({ type: 'blocked', reason: 'longBreak' });
      return { ok: false, reason: 'longBreak', events: events };
    }
    if (play.levelIndex < 2) {
      events.push({ type: 'blocked', reason: 'level', feature: 'toy' });
      return { ok: false, reason: 'level', events: events };
    }
    const toyDef = getToyForSpecies(play.species);
    const fromLeft = stage.x > play.stageWidth * 0.5;
    const startX = fromLeft ? 16 : play.stageWidth - 26;
    const customVx = isFiniteNumber(o.vx) ? o.vx : fromLeft ? 68 : -68;
    const customVy = isFiniteNumber(o.vy) ? o.vy : -52;
    play.gift = null;
    play.reaction = null;
    play.ambient = null;
    play.purr = null;
    play.hoverLook = null;
    if (play.reducedMotion) {
      play.toy = {
        id: toyDef.id,
        x: Math.min(play.maxX + 8, stage.x + 22),
        y: DESK_TOP_Y - 10,
        vx: 0,
        vy: 0,
        resting: true,
        ttl: 8,
        bats: 0,
        dragging: false,
        aiPhase: 'done',
        aiTimer: 0,
      };
      play.reaction = { type: 'pet', left: 1.0, duration: 1.0 };
      setEmote(play, 'star', 1.4);
      events.push({ type: 'sound', variant: 'toyBounce' });
      events.push({ type: 'speech', key: 'toy' });
      events.push({ type: 'toy', toyId: toyDef.id });
      return { ok: true, reason: 'ok', reduced: true, events: events };
    }
    play.toy = {
      id: toyDef.id,
      x: startX,
      y: 8,
      vx: customVx,
      vy: customVy,
      resting: false,
      ttl: TOY_TTL,
      bats: 0,
      dragging: false,
      aiPhase: 'notice',
      aiTimer: 0.2,
    };
    stage.facing = startX > stage.x ? 1 : -1;
    setEmote(play, 'exclaim', 0.9);
    events.push({ type: 'sound', variant: 'toyBounce' });
    events.push({ type: 'speech', key: 'toy' });
    events.push({ type: 'toy', toyId: toyDef.id });
    return { ok: true, reason: 'ok', reduced: false, events: events };
  }

  function startAmbient(play, stage, type, opts) {
    const events = [];
    const valid = AMBIENT_TYPES.indexOf(type) !== -1;
    if (!play || !stage || !valid) return events;
    const duration = type === 'doze' ? 1.8 : 1.45;
    play.ambient = { type: type, left: duration, duration: duration };
    const key = type === 'pounce' ? 'pounce' : type === 'doze' ? 'doze' : type;
    events.push({ type: 'speech', key: key, ambient: true });
    if (type === 'groom') setEmote(play, 'note', 1.2);
    else if (type === 'wag') setEmote(play, 'note', 1.2);
    else if (type === 'pounce') {
      setEmote(play, 'star', 1.3);
      if (!play.reducedMotion) {
        spawnPlayParticles(
          stage,
          'star',
          3,
          stage.x + (stage.facing > 0 ? 22 : 2),
          stage.y + 12,
          '#F6C453',
          opts && opts.rng
        );
      }
    } else if (type === 'doze') {
      setEmote(play, 'zzz', 1.3);
    }
    return events;
  }

  function endContinuousPurr(play, stage, opts) {
    return endPurr(play, stage, opts);
  }

  function startLift(play, stage, lx, ly, events) {
    if (!play || !stage) return false;
    if (isFocusRestrainedPlay(play) || isLongBreakPlay(play) || play.reducedMotion) return false;
    play.toy = null;
    play.gift = null;
    play.ambient = null;
    play.purr = null;
    play.reaction = null;
    play.lifted = true;
    play.dropping = false;
    play.dropVy = 0;
    play.liftX = clamp(lx - 12, play.minX, play.maxX);
    play.liftY = clamp(ly - 10, 0, PET_GROUND_Y);
    stage.x = play.liftX;
    holdStage(stage);
    setEmote(play, 'exclaim', 1.4);
    if (events) {
      events.push({ type: 'sound', variant: 'lift' });
      events.push({ type: 'speech', key: 'lift' });
      events.push({ type: 'lift' });
    }
    return true;
  }

  function moveLift(play, stage, lx, ly) {
    if (!play || !play.lifted) return false;
    play.liftX = clamp(lx - 12, play.minX, play.maxX);
    play.liftY = clamp(ly - 10, 0, PET_GROUND_Y);
    if (stage) {
      stage.x = play.liftX;
      stage.y = play.liftY;
    }
    return true;
  }

  function dropLift(play, stage, events) {
    if (!play || !play.lifted) return false;
    play.lifted = false;
    play.dropping = true;
    play.dropVy = 20;
    if (events) events.push({ type: 'liftDrop' });
    if (stage) stage.pose = 'dangle1';
    return true;
  }

  function finishDrop(play, stage, events, rng) {
    if (stage) stage.y = PET_GROUND_Y;
    play.dropping = false;
    play.dropVy = 0;
    play.reaction = { type: 'landSquish', left: 0.24, duration: 0.24 };
    if (!play.reducedMotion) {
      spawnPlayParticles(stage, 'dust', 2, stage.x + 12, DESK_TOP_Y - 1, '#D9AD8A', rng);
    }
    if (events) {
      events.push({ type: 'sound', variant: 'drop' });
      events.push({ type: 'speech', key: 'land' });
      events.push({ type: 'land' });
    }
    setEmote(play, 'heart', 1.0);
  }

  function stepPlayState(play, dtMs, ctx, rng) {
    const events = [];
    if (!play || typeof play !== 'object') return events;
    const c = ctx && typeof ctx === 'object' ? ctx : {};
    const stage = c.stage;
    const rand = typeof rng === 'function' ? rng : Math.random;
    const dt = Math.min(0.05, Math.max(0, isFiniteNumber(dtMs) ? dtMs / 1000 : 0));
    if (!stage) return events;

    if (typeof c.mode === 'string' && MODES.indexOf(c.mode) !== -1) play.mode = c.mode;
    if (typeof c.status === 'string' && STATUSES.indexOf(c.status) !== -1) play.status = c.status;
    if (typeof c.species === 'string' && isValidSpecies(c.species)) play.species = c.species;
    if (typeof c.levelIndex === 'number') play.levelIndex = normalizeLevelIndex(c.levelIndex);
    if (typeof c.hourBucket === 'number') play.hourBucket = normalizeHourBucket(c.hourBucket);
    if (typeof c.reducedMotion === 'boolean') play.reducedMotion = c.reducedMotion;
    if (typeof c.focusCount === 'number') play.focusCount = normalizeFocusCount(c.focusCount);
    if (typeof c.stageWidth === 'number' && isFinite(c.stageWidth) && c.stageWidth >= 88) {
      play.stageWidth = Math.max(88, Math.min(180, Math.round(c.stageWidth)));
      play.minX = 14;
      play.maxX = Math.max(play.minX + 12, play.stageWidth - 38);
    }

    play.time += dt;
    resetOverlay(play);

    if (play.emote) {
      play.emote.left -= dt;
      if (play.emote.left <= 0) play.emote = null;
    }
    if (play.hoverLook) {
      play.hoverLook.left -= dt;
      if (play.hoverLook.left <= 0) play.hoverLook = null;
    }

    const focusRestrained = isFocusRestrainedPlay(play);
    const longBreak = isLongBreakPlay(play);

    /* 克制保护：专注进行中 / 长休睡眠：自动收起玩具与礼物、安全放下、停止待机 */
    if (focusRestrained || longBreak) {
      if (play.toy) {
        play.toy = null;
        events.push({ type: 'toyPutAway' });
      }
      if (play.gift) {
        play.gift = null;
        events.push({ type: 'giftPutAway' });
      }
      if (play.purr) play.purr = null;
      if (play.lifted || play.dropping) {
        safeDrop(play, stage, events, rand);
        play.reaction = null;
      }
      play.ambient = null;
      play.hoverLook = null;
      play.giftTimer = GIFT_IDLE_SECONDS;
      resetOverlay(play);
    }

    /* 1) 拎起 / 下落 */
    if (play.lifted && !focusRestrained && !longBreak) {
      const pose = play.reducedMotion
        ? 'petHappy'
        : Math.floor(play.time * 5.2) % 2 === 0
          ? 'dangle1'
          : 'dangle2';
      stage.x = play.liftX;
      setOverlay(play, stage, pose, play.liftY);
      holdStage(stage);
      return events;
    }
    if (play.dropping) {
      if (play.reducedMotion) {
        finishDrop(play, stage, events, rand);
        holdStage(stage);
        setOverlay(play, stage, 'petHappy', PET_GROUND_Y);
        return events;
      }
      play.dropVy += DROP_GRAVITY * dt;
      stage.y = Math.min(PET_GROUND_Y + 12, stage.y + play.dropVy * dt);
      if (stage.y >= PET_GROUND_Y) {
        finishDrop(play, stage, events, rand);
      } else {
        setOverlay(play, stage, 'dangle1', stage.y);
        holdStage(stage);
        return events;
      }
    }

    /* 2) 长按持续撸毛 */
    if (play.purr && play.purr.active) {
      const p = play.purr;
      p.time += dt;
      p.heartTick += dt;
      const maxT = p.autoDuration > 0 ? p.autoDuration : PURR_MAX_SECONDS;
      const pose = play.reducedMotion
        ? 'purr1'
        : Math.floor(p.time * 3.8) % 2 === 0
          ? 'purr1'
          : 'purr2';
      stage.y = PET_GROUND_Y;
      setOverlay(play, stage, pose, PET_GROUND_Y);
      holdStage(stage);
      if (!play.reducedMotion && p.heartTick >= PURR_HEART_INTERVAL) {
        p.heartTick = 0;
        spawnPlayParticles(stage, 'heart', 1, stage.x + 12, stage.y + 4, '#E86161', rand);
        events.push({ type: 'sound', variant: 'purr' });
      }
      if (p.time >= maxT) {
        const endEvents = endPurr(play, stage, { rng: rand });
        endEvents.forEach(function (ev) {
          events.push(ev);
        });
        releaseStage(stage, rand);
      }
      return events;
    }

    /* 3) V2 主动反应覆盖 */
    if (play.reaction) {
      const rx = play.reaction;
      rx.left -= dt;
      const elapsed = rx.duration - Math.max(0, rx.left);
      if (play.reducedMotion) {
        const pose = getReducedPose(rx.type);
        stage.y = PET_GROUND_Y;
        setOverlay(play, stage, pose, PET_GROUND_Y);
        holdStage(stage);
        if (rx.left <= 0) {
          play.reaction = null;
          resetOverlay(play);
          releaseStage(stage, rand);
        }
        return events;
      }
      if (rx.type === 'welcome') {
        const targetX = Math.round(play.stageWidth * 0.5) - 12;
        if (elapsed < 0.7 && Math.abs(stage.x - targetX) > 3) {
          const dir = targetX > stage.x ? 1 : -1;
          stage.facing = dir;
          stage.x = clamp(stage.x + dir * 68 * dt, play.minX, play.maxX);
          const fr = Math.floor(play.time * 7.5) % 4;
          setOverlay(play, stage, ['walk1', 'stand', 'walk2', 'stand'][fr], PET_GROUND_Y);
        } else if (elapsed < 1.3) {
          const pose = Math.floor(elapsed * 4.5) % 2 === 0 ? 'nuzzle1' : 'nuzzle2';
          setOverlay(play, stage, pose, PET_GROUND_Y);
        } else {
          setOverlay(play, stage, 'heartPose', PET_GROUND_Y - 2);
        }
      } else {
        const rp = getReactionPose(rx.type, elapsed, { reducedMotion: false });
        setOverlay(play, stage, rp.pose, rp.y);
      }
      holdStage(stage);
      if (rx.left <= 0) {
        play.reaction = null;
        stage.y = PET_GROUND_Y;
        resetOverlay(play);
        releaseStage(stage, rand);
      }
      return events;
    }

    /* 4) 玩具物理 + 5 阶段追逐 AI */
    if (play.toy) {
      const toy = play.toy;
      const toyDef = getToy(toy.id) || PLAY_TOYS.yarnBall;
      toy.ttl -= dt;
      if (play.reducedMotion) {
        if (toy.ttl <= 0) play.toy = null;
        return events;
      }
      if (!toy.dragging) {
        toy.vy += GRAVITY * dt;
        toy.x += toy.vx * dt;
        toy.y += toy.vy * dt;
        const floorY = TOY_REST_Y;
        if (toy.y >= floorY) {
          toy.y = floorY;
          if (Math.abs(toy.vy) > 16) {
            toy.vy = -toy.vy * toyDef.restitution;
            toy.vx *= toyDef.friction;
            events.push({ type: 'sound', variant: 'toyBounce' });
          } else {
            toy.vy = 0;
            toy.vx *= Math.pow(toyDef.friction, dt * 18);
            if (Math.abs(toy.vx) < 3) {
              toy.vx = 0;
              toy.resting = true;
            }
          }
        }
        const minToyX = TOY_MIN_X;
        const maxToyX = Math.max(minToyX + 2, play.stageWidth - TOY_RIGHT_MARGIN);
        if (toy.x < minToyX) {
          toy.x = minToyX;
          toy.vx = Math.abs(toy.vx) * 0.75;
        }
        if (toy.x > maxToyX) {
          toy.x = maxToyX;
          toy.vx = -Math.abs(toy.vx) * 0.75;
        }
      }

      if (!toy.dragging && toy.aiPhase !== 'done') {
        const petCenter = stage.x + 12;
        const toyCenter = toy.x + 5;
        const dx = toyCenter - petCenter;
        stage.facing = dx >= 0 ? 1 : -1;
        stage.y = PET_GROUND_Y;
        if (toy.aiPhase === 'notice') {
          setOverlay(play, stage, dx >= 0 ? 'peekR' : 'peekL', PET_GROUND_Y);
          toy.aiTimer -= dt;
          if (toy.aiTimer <= 0) toy.aiPhase = 'chase';
          holdStage(stage);
        } else if (toy.aiPhase === 'chase') {
          if (Math.abs(dx) > 15) {
            stage.x = clamp(stage.x + stage.facing * 52 * dt, play.minX, play.maxX);
            const fr = Math.floor(play.time * 7.5) % 4;
            setOverlay(play, stage, ['walk1', 'stand', 'walk2', 'stand'][fr], PET_GROUND_Y);
          } else {
            toy.aiPhase = 'pounce1';
            toy.aiTimer = 0.22;
          }
          holdStage(stage);
        } else if (toy.aiPhase === 'pounce1') {
          setOverlay(play, stage, 'pounce1', PET_GROUND_Y);
          toy.aiTimer -= dt;
          if (toy.aiTimer <= 0) {
            toy.aiPhase = 'pounce2';
            toy.aiTimer = 0.26;
            toy.bats += 1;
            const bounceDir = stage.x < play.stageWidth * 0.5 ? 1 : -1;
            toy.vx = bounceDir * (58 + rand() * 28);
            toy.vy = -(48 + rand() * 22);
            toy.resting = false;
            spawnPlayParticles(stage, 'star', 4, toyCenter, toy.y, toyDef.particleColor, rand);
            setEmote(play, 'star', 1.1);
            events.push({ type: 'sound', variant: 'toyBounce' });
          }
          holdStage(stage);
        } else if (toy.aiPhase === 'pounce2') {
          setOverlay(play, stage, 'pounce2', PET_GROUND_Y - 3);
          toy.aiTimer -= dt;
          if (toy.aiTimer <= 0) {
            stage.y = PET_GROUND_Y;
            if (toy.bats < TOY_BATS_MAX) {
              toy.aiPhase = 'chase';
            } else {
              toy.aiPhase = 'settle';
              toy.aiTimer = 0.65;
              setEmote(play, 'heart', 1.3);
            }
          }
          holdStage(stage);
        } else if (toy.aiPhase === 'settle') {
          setOverlay(play, stage, 'petHappy', PET_GROUND_Y);
          toy.aiTimer -= dt;
          if (toy.aiTimer <= 0) {
            toy.aiPhase = 'done';
            releaseStage(stage, rand);
          }
          holdStage(stage);
        }
        if (toy.ttl <= 0) play.toy = null;
        if (play.toy && play.toy.aiPhase !== 'done') return events;
      }
      if (play.toy && play.toy.ttl <= 0) play.toy = null;
    }

    /* 5) Lv.4 礼物状态机 */
    if (play.gift && play.gift.phase !== 'placed') {
      const gf = play.gift;
      const target = gf.phase === 'fetch' ? gf.edgeX : gf.dropX;
      const dx = target - stage.x;
      if (Math.abs(dx) > 3) {
        stage.facing = dx > 0 ? 1 : -1;
        stage.x = clamp(stage.x + stage.facing * 46 * dt, play.minX, play.maxX);
        const fr = Math.floor(play.time * 7.1) % 4;
        setOverlay(play, stage, ['walk1', 'stand', 'walk2', 'stand'][fr], PET_GROUND_Y);
        if (gf.phase === 'carry') {
          gf.x = Math.round(stage.x + (stage.facing > 0 ? 17 : -3));
          gf.y = Math.round(stage.y + 10);
        }
      } else if (gf.phase === 'fetch') {
        gf.phase = 'carry';
      } else {
        gf.phase = 'placed';
        gf.x = Math.round(stage.x + (stage.facing > 0 ? 20 : -8));
        gf.y = DESK_TOP_Y - 8;
        gf.ttl = GIFT_TTL;
        play.reaction = { type: 'pet', left: 0.9, duration: 0.9 };
        setEmote(play, 'gift', 2.4);
        events.push({ type: 'sound', variant: 'gift' });
        events.push({ type: 'speech', key: 'gift' });
        resetOverlay(play);
      }
      holdStage(stage);
      return events;
    }
    if (play.gift && play.gift.phase === 'placed') {
      play.gift.ttl -= dt;
      if (play.gift.ttl <= 0) play.gift = null;
    }

    /* 6) V2 待机微动作 */
    if (play.ambient) {
      const aa = play.ambient;
      aa.left -= dt;
      const elapsed = aa.duration - Math.max(0, aa.left);
      if (play.reducedMotion) {
        setOverlay(play, stage, getReducedPose(aa.type), PET_GROUND_Y);
      } else {
        const ap = getAmbientPose(aa.type, elapsed);
        setOverlay(play, stage, ap.pose, ap.y);
      }
      if (aa.left <= 0) {
        play.ambient = null;
        resetOverlay(play);
        releaseStage(stage, rand);
      }
      return events;
    }

    /* 7) 光标轻跟随（仅 idle/shortBreak 坐姿且无反应） */
    if (
      play.hoverLook &&
      !play.reducedMotion &&
      !focusRestrained &&
      !longBreak &&
      !stage.reaction &&
      (stage.subState === 'sit' || stage.ambientAction === 'shortBreak')
    ) {
      const pose = play.hoverLook.dir > 0 ? 'peekR' : 'peekL';
      setOverlay(play, stage, pose, PET_GROUND_Y);
      return events;
    }

    /* 8) 待机 V2 调度（独立随机流，绝不消耗 stepPixelStage 的 rng 序列） */
    const shortBreakLike = stage.ambientAction === 'shortBreak';
    const idleSitLike = stage.ambientAction === 'idle' && stage.subState === 'sit';
    const eligible =
      !focusRestrained &&
      !longBreak &&
      !play.reducedMotion &&
      !stage.reaction &&
      !play.toy &&
      !play.gift &&
      !(play.purr && play.purr.active) &&
      !play.lifted &&
      !play.dropping &&
      !play.reaction &&
      (stage.microLeft || 0) <= 0 &&
      (idleSitLike || shortBreakLike);

    if (eligible) {
      play.ambientTimer -= dt;
      if (play.ambientTimer <= 0) {
        play.ambientTimer = AMBIENT_RESET_MIN + rand() * AMBIENT_RESET_SPAN;
        const type = pickAmbientType(play.species, play.levelIndex, play.hourBucket, rand);
        const ambEvents = startAmbient(play, stage, type, { rng: rand });
        ambEvents.forEach(function (ev) {
          events.push(ev);
        });
        const ap = getAmbientPose(type, 0);
        setOverlay(play, stage, ap.pose, ap.y);
        return events;
      }
      if (play.levelIndex >= 3) {
        play.giftTimer -= dt;
        if (play.giftTimer <= 0) {
          if (canStartGift(play)) {
            const giftRes = startGiftDelivery(play, stage, { auto: true });
            giftRes.events.forEach(function (ev) {
              events.push(ev);
            });
            if (giftRes.ok) return events;
          } else {
            play.giftTimer = 4;
          }
        }
      }
    }

    return events;
  }

  /* ======================================================================
     9. Pointer 手势消歧纯状态机
     ====================================================================== */

  function createPointerState() {
    return {
      active: false,
      id: null,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      startTime: 0,
      lastTime: 0,
      vx: 0,
      vy: 0,
      hit: null,
      moved: false,
      mode: 'pending',
      doubleTapAt: 0,
      doubleTapX: 0,
      doubleTapY: 0,
      lastPartTapAt: 0,
      suppressClickUntil: 0,
      longPressFired: false,
    };
  }

  function computePointerHit(ctx, lx, ly, hitOverride) {
    if (typeof hitOverride === 'string' && hitOverride) return hitOverride;
    if (ctx && typeof ctx.hitTest === 'function') {
      const result = ctx.hitTest(lx, ly);
      if (typeof result === 'string') return result;
    }
    return 'desk';
  }

  function pointerContextFlags(play, ctx) {
    const c = ctx && typeof ctx === 'object' ? ctx : {};
    const focusRestrained =
      typeof c.focusRestrained === 'boolean'
        ? c.focusRestrained
        : !!play && isFocusRestrainedPlay(play);
    const longBreak =
      typeof c.longBreak === 'boolean' ? c.longBreak : !!play && isLongBreakPlay(play);
    const reducedMotion =
      typeof c.reducedMotion === 'boolean' ? c.reducedMotion : !!(play && play.reducedMotion);
    const levelIndex =
      typeof c.levelIndex === 'number'
        ? normalizeLevelIndex(c.levelIndex)
        : play
          ? normalizeLevelIndex(play.levelIndex)
          : 0;
    return { focusRestrained: focusRestrained, longBreak: longBreak, reducedMotion: reducedMotion, levelIndex: levelIndex };
  }

  function stepPointerGesture(prev, event, ctx) {
    const base = prev && typeof prev === 'object' ? Object.assign({}, prev) : createPointerState();
    const evt = event && typeof event === 'object' ? event : {};
    const c = ctx && typeof ctx === 'object' ? ctx : {};
    const flags = pointerContextFlags(c.play, c);
    const nowMs = isFiniteNumber(evt.nowMs) ? evt.nowMs : 0;
    const lx = isFiniteNumber(evt.lx) ? evt.lx : 0;
    const ly = isFiniteNumber(evt.ly) ? evt.ly : 0;
    const actions = [];
    const type = evt.type;

    if (type === 'down') {
      if (evt.isPrimary === false) return { state: base, actions: actions };
      if (evt.pointerType === 'mouse' && typeof evt.button === 'number' && evt.button !== 0) {
        return { state: base, actions: actions };
      }
      base.active = true;
      base.id = typeof evt.pointerId === 'number' ? evt.pointerId : 0;
      base.startX = lx;
      base.startY = ly;
      base.lastX = lx;
      base.lastY = ly;
      base.startTime = nowMs;
      base.lastTime = nowMs;
      base.vx = 0;
      base.vy = 0;
      base.hit = computePointerHit(c, lx, ly, evt.hit);
      base.moved = false;
      base.mode = 'pending';
      base.longPressFired = false;
      return { state: base, actions: actions };
    }

    if (type === 'move') {
      if (!base.active || (typeof evt.pointerId === 'number' && evt.pointerId !== base.id)) {
        return { state: base, actions: actions };
      }
      const dx = lx - base.startX;
      const dy = ly - base.startY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const dt = Math.max(0.016, (nowMs - base.lastTime) / 1000);
      base.vx = (lx - base.lastX) / dt;
      base.vy = (ly - base.lastY) / dt;
      base.lastX = lx;
      base.lastY = ly;
      base.lastTime = nowMs;
      if (dist > MOVE_THRESHOLD && !base.moved) {
        base.moved = true;
        if (base.hit === 'toy' && c.toyExists && !flags.reducedMotion) {
          base.mode = 'dragToy';
          actions.push({ type: 'toyDragStart' });
        } else if (
          (base.hit === 'head' || base.hit === 'belly' || base.hit === 'tailOrPaw') &&
          base.mode !== 'purr' &&
          base.mode !== 'lift' &&
          !flags.focusRestrained &&
          !flags.longBreak &&
          !flags.reducedMotion
        ) {
          base.mode = 'lift';
          actions.push({
            type: 'liftStart',
            lx: lx,
            ly: ly,
            x: clamp(lx - 12, isFiniteNumber(c.minX) ? c.minX : 14, isFiniteNumber(c.maxX) ? c.maxX : 82),
            y: clamp(ly - 10, 0, PET_GROUND_Y),
          });
        }
      }
      if (base.mode === 'lift') {
        actions.push({
          type: 'liftMove',
          lx: lx,
          ly: ly,
          x: clamp(lx - 12, isFiniteNumber(c.minX) ? c.minX : 14, isFiniteNumber(c.maxX) ? c.maxX : 82),
          y: clamp(ly - 10, 0, PET_GROUND_Y),
        });
      } else if (base.mode === 'dragToy' && c.toyExists) {
        const sw = isFiniteNumber(c.stageWidth) ? c.stageWidth : 120;
        actions.push({
          type: 'toyDragMove',
          x: clamp(lx - 5, TOY_MIN_X, Math.max(TOY_MIN_X + 2, sw - TOY_RIGHT_MARGIN)),
          y: clamp(ly - 5, 2, DESK_TOP_Y - 10),
        });
      }
      return { state: base, actions: actions };
    }

    if (type === 'hold') {
      if (!base.active || base.moved || base.mode !== 'pending') {
        return { state: base, actions: actions };
      }
      if (nowMs - base.startTime < LONG_PRESS_MS) {
        return { state: base, actions: actions };
      }
      const onPet = base.hit === 'head' || base.hit === 'belly' || base.hit === 'tailOrPaw';
      if (!onPet) return { state: base, actions: actions };
      if (flags.focusRestrained) {
        actions.push({ type: 'blocked', reason: 'focus', feature: 'purr' });
        return { state: base, actions: actions };
      }
      if (flags.longBreak) {
        actions.push({ type: 'blocked', reason: 'longBreak', feature: 'purr' });
        return { state: base, actions: actions };
      }
      if (flags.levelIndex < 1) {
        actions.push({ type: 'blocked', reason: 'level', feature: 'purr' });
        return { state: base, actions: actions };
      }
      if (base.mode === 'pending') {
        base.mode = 'purr';
        base.longPressFired = true;
        base.suppressClickUntil = nowMs + 400;
        actions.push({ type: 'purrStart', autoDuration: 0 });
      }
      return { state: base, actions: actions };
    }

    if (type === 'up' || type === 'cancel') {
      if (!base.active) return { state: base, actions: actions };
      if (typeof evt.pointerId === 'number' && evt.pointerId !== base.id) {
        return { state: base, actions: actions };
      }
      const mode = base.mode;
      const hit = base.hit;
      const moved = base.moved;
      const vx = base.vx;
      const vy = base.vy;
      base.active = false;
      base.id = null;
      base.mode = 'pending';
      const cancelled = type === 'cancel';

      if (mode === 'purr') {
        base.suppressClickUntil = nowMs + 400;
        actions.push({ type: 'purrEnd' });
        return { state: base, actions: actions };
      }
      if (mode === 'lift') {
        base.suppressClickUntil = nowMs + 400;
        actions.push({ type: 'liftDrop', cancelled: cancelled });
        return { state: base, actions: actions };
      }
      if (mode === 'dragToy') {
        base.suppressClickUntil = nowMs + 400;
        if (cancelled) {
          actions.push({ type: 'toyDragCancel' });
        } else {
          actions.push({
            type: 'toyThrow',
            vx: clamp(vx * 0.65, -TOY_MAX_VX, TOY_MAX_VX),
            vy: clamp(vy * 0.65 - 18, -TOY_MAX_VY, TOY_DOWN_MAX_VY),
          });
        }
        return { state: base, actions: actions };
      }
      if (cancelled || moved) return { state: base, actions: actions };

      if (hit === 'gift' && c.giftPlaced) {
        actions.push({ type: 'openGift' });
        return { state: base, actions: actions };
      }
      if (hit === 'toy' && c.toyExists) {
        base.suppressClickUntil = nowMs + 250;
        actions.push({ type: 'toyTap' });
        return { state: base, actions: actions };
      }
      if (hit === 'head' || hit === 'belly' || hit === 'tailOrPaw') {
        const ddx = lx - base.doubleTapX;
        const ddy = ly - base.doubleTapY;
        const dist = Math.sqrt(ddx * ddx + ddy * ddy);
        const isDouble =
          base.doubleTapAt > 0 &&
          nowMs - base.doubleTapAt <= DOUBLE_TAP_MS &&
          dist <= DOUBLE_TAP_DIST &&
          flags.levelIndex >= 2 &&
          !flags.focusRestrained &&
          !flags.longBreak;
        if (isDouble) {
          base.doubleTapAt = 0;
          if (hit === 'head') {
            actions.push({ type: 'headTap', doubleTap: true });
            actions.push({ type: 'nuzzle' });
          } else {
            actions.push({ type: 'nuzzle' });
          }
          return { state: base, actions: actions };
        }
        base.doubleTapAt = nowMs;
        base.doubleTapX = lx;
        base.doubleTapY = ly;
        if (hit === 'head') {
          actions.push({ type: 'headTap', doubleTap: false });
        } else if (hit === 'belly') {
          if (nowMs - base.lastPartTapAt < PART_COOLDOWN_MS) {
            return { state: base, actions: actions };
          }
          base.lastPartTapAt = nowMs;
          actions.push({ type: 'bellyPoke' });
        } else {
          if (nowMs - base.lastPartTapAt < PART_COOLDOWN_MS) {
            return { state: base, actions: actions };
          }
          base.lastPartTapAt = nowMs;
          actions.push({ type: 'tailPoke' });
        }
        return { state: base, actions: actions };
      }

      if (hit === 'desk') {
        if (flags.longBreak) {
          actions.push({ type: 'blocked', reason: 'longBreak', feature: 'summon' });
          return { state: base, actions: actions };
        }
        if (c.hasReaction) {
          actions.push({ type: 'deskNoop' });
          return { state: base, actions: actions };
        }
        actions.push({
          type: 'deskSummon',
          lx: lx,
          targetX: clamp(Math.round(lx - 12), isFiniteNumber(c.minX) ? c.minX : 14, isFiniteNumber(c.maxX) ? c.maxX : 82),
        });
        return { state: base, actions: actions };
      }
      return { state: base, actions: actions };
    }

    return { state: base, actions: actions };
  }

  function shouldSuppressClick(pstate, nowMs) {
    if (!pstate || typeof pstate !== 'object') return false;
    return isFiniteNumber(nowMs) && nowMs < pstate.suppressClickUntil;
  }

  /* ======================================================================
     10. 独立存储 timeDemo.play.v1（仅重逢时间戳 + 今日已拆纸条数）
     ====================================================================== */

  function createDefaultPlayStorage() {
    return {
      schemaVersion: PLAY_SCHEMA_VERSION,
      lastSeenAt: 0,
      lastReunionAt: 0,
      dateKey: '',
      fortunesOpenedToday: 0,
    };
  }

  function toNonNegativeInt(value, fallback, max) {
    if (!isFiniteNumber(value)) return fallback;
    const floored = Math.floor(value);
    if (floored < 0) return 0;
    const limit = isFiniteNumber(max) ? max : Number.MAX_SAFE_INTEGER;
    return floored > limit ? limit : floored;
  }

  function normalizePlayStorage(raw, todayKey) {
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const schemaVersion =
      isFiniteNumber(source.schemaVersion) &&
      Number.isInteger(source.schemaVersion) &&
      source.schemaVersion > 0
        ? source.schemaVersion
        : PLAY_SCHEMA_VERSION;
    const lastSeenAt = toNonNegativeInt(source.lastSeenAt, 0);
    const lastReunionAt = toNonNegativeInt(source.lastReunionAt, 0);
    let dateKey = typeof source.dateKey === 'string' ? source.dateKey.slice(0, 32) : '';
    let fortunesOpenedToday = toNonNegativeInt(source.fortunesOpenedToday, 0, 9999);
    if (typeof todayKey === 'string' && todayKey) {
      if (dateKey !== todayKey) {
        dateKey = todayKey.slice(0, 32);
        fortunesOpenedToday = 0;
      }
    }
    return {
      schemaVersion: schemaVersion,
      lastSeenAt: lastSeenAt,
      lastReunionAt: lastReunionAt,
      dateKey: dateKey,
      fortunesOpenedToday: fortunesOpenedToday,
    };
  }

  function serializePlayStorage(state, todayKey) {
    return normalizePlayStorage(state, todayKey);
  }

  function loadPlayStorage(storage, todayKey) {
    try {
      if (!storage || typeof storage.getItem !== 'function') {
        return normalizePlayStorage(createDefaultPlayStorage(), todayKey);
      }
      const rawText = storage.getItem(PLAY_STORAGE_KEY);
      if (typeof rawText !== 'string' || rawText.trim() === '') {
        return normalizePlayStorage(createDefaultPlayStorage(), todayKey);
      }
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (error) {
        return normalizePlayStorage(createDefaultPlayStorage(), todayKey);
      }
      return normalizePlayStorage(parsed, todayKey);
    } catch (error) {
      return normalizePlayStorage(createDefaultPlayStorage(), todayKey);
    }
  }

  function savePlayStorage(storage, state, todayKey) {
    try {
      if (!storage || typeof storage.setItem !== 'function') return false;
      const payload = serializePlayStorage(state, todayKey);
      storage.setItem(PLAY_STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch (error) {
      return false;
    }
  }

  function recordFortuneOpened(state, dateKey, nowMs) {
    const safe = normalizePlayStorage(state, dateKey);
    safe.fortunesOpenedToday = Math.min(9999, safe.fortunesOpenedToday + 1);
    if (isFiniteNumber(nowMs) && nowMs > 0) safe.lastSeenAt = Math.max(safe.lastSeenAt, Math.floor(nowMs));
    return safe;
  }

  function updateLastSeen(state, nowMs) {
    const safe = normalizePlayStorage(state);
    if (isFiniteNumber(nowMs) && nowMs > 0) {
      safe.lastSeenAt = Math.max(safe.lastSeenAt, Math.floor(nowMs));
    }
    return safe;
  }

  function shouldTriggerReunion(state, nowMs) {
    const safe = normalizePlayStorage(state);
    if (!isFiniteNumber(nowMs) || nowMs <= 0) return false;
    if (safe.lastSeenAt <= 0) return false;
    return nowMs - safe.lastSeenAt >= REUNION_GAP_MS;
  }

  function recordReunion(state, nowMs) {
    const safe = normalizePlayStorage(state);
    if (isFiniteNumber(nowMs) && nowMs > 0) {
      safe.lastReunionAt = Math.floor(nowMs);
      safe.lastSeenAt = Math.floor(nowMs);
    }
    return safe;
  }

  /* ======================================================================
     11. 导出（冻结）
     ====================================================================== */

  return Object.freeze({
    PLAY_SCHEMA_VERSION: PLAY_SCHEMA_VERSION,
    PLAY_STORAGE_KEY: PLAY_STORAGE_KEY,
    SPRITE_SIZE: SPRITE_SIZE,
    DESK_TOP_Y: DESK_TOP_Y,
    PET_GROUND_Y: PET_GROUND_Y,
    STAGE_LOGICAL_HEIGHT: STAGE_LOGICAL_HEIGHT,
    TOY_SIZE: TOY_SIZE,
    TOY_REST_Y: TOY_REST_Y,
    TOY_MIN_X: TOY_MIN_X,
    TOY_RIGHT_MARGIN: TOY_RIGHT_MARGIN,
    TOY_TTL: TOY_TTL,
    TOY_BATS_MAX: TOY_BATS_MAX,
    GRAVITY: GRAVITY,
    DROP_GRAVITY: DROP_GRAVITY,
    TOY_MAX_VX: TOY_MAX_VX,
    TOY_MAX_VY: TOY_MAX_VY,
    LONG_PRESS_MS: LONG_PRESS_MS,
    MOVE_THRESHOLD: MOVE_THRESHOLD,
    DOUBLE_TAP_MS: DOUBLE_TAP_MS,
    DOUBLE_TAP_DIST: DOUBLE_TAP_DIST,
    PART_COOLDOWN_MS: PART_COOLDOWN_MS,
    PURR_MAX_SECONDS: PURR_MAX_SECONDS,
    PURR_AUTO_DEFAULT: PURR_AUTO_DEFAULT,
    PURR_HEART_INTERVAL: PURR_HEART_INTERVAL,
    AMBIENT_INITIAL: AMBIENT_INITIAL,
    AMBIENT_RESET_MIN: AMBIENT_RESET_MIN,
    AMBIENT_RESET_SPAN: AMBIENT_RESET_SPAN,
    GIFT_IDLE_SECONDS: GIFT_IDLE_SECONDS,
    GIFT_COOLDOWN_MS: GIFT_COOLDOWN_MS,
    GIFT_TTL: GIFT_TTL,
    REUNION_GAP_MS: REUNION_GAP_MS,
    HOVER_LOOK_SECONDS: HOVER_LOOK_SECONDS,
    MAX_PARTICLES: MAX_PARTICLES,
    SPECIES_IDS: SPECIES_IDS,
    MODES: MODES,
    STATUSES: STATUSES,
    HOUR_BUCKETS: HOUR_BUCKETS,
    PLAY_TOYS: PLAY_TOYS,
    EMOTE_ICONS: EMOTE_ICONS,
    GIFT_ITEMS: GIFT_ITEMS,
    GIFT_BASE_GRID: GIFT_BASE_GRID,
    SPECIES_TOY_MAP: SPECIES_TOY_MAP,
    SPECIES_PARTS: SPECIES_PARTS,
    INTIMACY_PERKS: INTIMACY_PERKS,
    PLAY_LINES: PLAY_LINES,
    PLAY_HINTS: PLAY_HINTS,
    SPECIES_BASE_WEIGHTS: SPECIES_BASE_WEIGHTS,
    AMBIENT_TYPES: AMBIENT_TYPES,
    MEMENTO_THRESHOLDS: MEMENTO_THRESHOLDS,
    isValidSpecies: isValidSpecies,
    normalizeSpecies: normalizeSpecies,
    normalizeLevelIndex: normalizeLevelIndex,
    normalizeHourBucket: normalizeHourBucket,
    getHourBucketForHour: getHourBucketForHour,
    getToy: getToy,
    getEmote: getEmote,
    getToyForSpecies: getToyForSpecies,
    getGiftForSpecies: getGiftForSpecies,
    getGiftItem: getGiftItem,
    getSpeciesParts: getSpeciesParts,
    getPartAt: getPartAt,
    getIntimacyUnlocks: getIntimacyUnlocks,
    pickPlayLine: pickPlayLine,
    pickFortune: pickFortune,
    getUnlockHint: getUnlockHint,
    getSpeciesAmbientWeights: getSpeciesAmbientWeights,
    pickAmbientType: pickAmbientType,
    getMementoTier: getMementoTier,
    getMementos: getMementos,
    getReducedPose: getReducedPose,
    getReactionPose: getReactionPose,
    getAmbientPose: getAmbientPose,
    drawPixelGrid: drawPixelGrid,
    drawEmoteBubble: drawEmoteBubble,
    createPlayState: createPlayState,
    syncPlayContext: syncPlayContext,
    isFocusRestrainedPlay: isFocusRestrainedPlay,
    isLongBreakPlay: isLongBreakPlay,
    setEmote: setEmote,
    clearPlayEntities: clearPlayEntities,
    safeDrop: safeDrop,
    startGiftDelivery: startGiftDelivery,
    openGiftOnDesk: openGiftOnDesk,
    startPurr: startPurr,
    endPurr: endPurr,
    endContinuousPurr: endContinuousPurr,
    startNuzzle: startNuzzle,
    startTickle: startTickle,
    startWagReaction: startWagReaction,
    startWelcome: startWelcome,
    throwToy: throwToy,
    startAmbient: startAmbient,
    startLift: startLift,
    moveLift: moveLift,
    dropLift: dropLift,
    finishDrop: finishDrop,
    stepPlayState: stepPlayState,
    createPointerState: createPointerState,
    stepPointerGesture: stepPointerGesture,
    shouldSuppressClick: shouldSuppressClick,
    createDefaultPlayStorage: createDefaultPlayStorage,
    normalizePlayStorage: normalizePlayStorage,
    serializePlayStorage: serializePlayStorage,
    loadPlayStorage: loadPlayStorage,
    savePlayStorage: savePlayStorage,
    recordFortuneOpened: recordFortuneOpened,
    updateLastSeen: updateLastSeen,
    shouldTriggerReunion: shouldTriggerReunion,
    recordReunion: recordReunion,
  });
});
