/**
 * Геном бота: **схема** (какие ключи есть у героя и у тела) и «чистая» проекция чисел.
 *
 * Наборы героев собирает `policy.js` при загрузке (`HERO_GENES`): там живёт база весов и профили, и
 * `projectHero` раскладывает их по ключам схемы. Обратной зависимости нет намеренно — иначе модули
 * импортируют друг друга и набор строится из себя самого.
 *
 * Схема — `.docs/bot-genes/gene-schema.md`, наборы — `.docs/bot-genes/*-genes.md`. Ключ, которого нет в схеме,
 * попасть в набор не может: тест `tests/unit/bot/genome.test.js` сверяет состав.
 */

/** 121 ключ набора героя — схема `.docs/bot-genes/gene-schema.md` §2. */
export const HERO_KEYS = [
  'attack',
  'step',
  'stepCloser',
  'stepAway',
  'hold',
  'terrain',
  'defend',
  'defendPass',
  'pass',
  'movePass',
  'movePassIdle',
  'fatigue',
  'choke',
  'contact',
  'spacing',
  'moveWasted',
  'boostValue',
  'boostChase',
  'actionValue',
  'actionMarginal',
  'cardAttack',
  'cardIdle',
  'cardCost',
  'keep',
  'cardValue',
  'effect',
  'drawStarving',
  'drawAttack',
  'drawIdle',
  'handSetup',
  'holdForThreshold',
  'keepRevive',
  'hybridFlex',
  'hybridSpend',
  'deadCardDisposal',
  'reserveTarget',
  'reserveLow',
  'reserveHigh',
  'reservePreserve',
  'finish',
  'heroTarget',
  'target',
  'attackers',
  'option',
  'optionCost',
  'finishBody',
  'overkill',
  'defendBody',
  'bait',
  'lead',
  'teleport',
  'banish',
  'banishToTerrain',
  'exposed',
  'exposedStarving',
  'guard',
  'guardFloor',
  'foeguard',
  'foeroom',
  'foeterrain',
  'place',
  'spread',
  'throughEnemies',
  'setupTargetTerrain',
  'areaControl',
  'setupOwnTerrain',
  'condition',
  'picked',
  'cancel',
  'sleightBase',
  'sleightPrior',
  'estimate',
  'stock',
  'damageHp',
  'damageKill',
  'selfHp',
  'lost',
  'defendEarly',
  'bomb',
  'bombfuel',
  'discardWorth',
  'discardLimit',
  'defenseStrip',
  'blindDuration',
  'actionDenial',
  'tokenPhase',
  'pull',
  'junctionValue',
  'hpRange',
  'clearStatus',
  'discardBlind',
  'resonance',
  'resonanceThreshold',
  'accelerateShard',
  'lastspirit',
  'skillpick',
  'spiritBurn',
  'scales',
  'noreturn',
  'foecard',
  'defer',
  'handstill',
  'stillness',
  'drawShort',
  'swap',
  'swapHero',
  'swapBody',
  'swapPatience',
  'swapAfterAttack',
  'swapEmergency',
  'swapThreat',
  'anchor',
  'pairTank',
  'setupAdjacent',
  'setupSameArea',
  'exposedNoToto',
  'noTotoDefense',
  'noTotoDraw',
  'noTotoAggression',
  'handPunch',
  'barrierTrade',
];

/** 18 ключей набора тела — схема §3. */
export const BODY_KEYS = [
  'step',
  'stepCloser',
  'stepAway',
  'hold',
  'guard',
  'guardFloor',
  'foeguard',
  'foeroom',
  'foeterrain',
  'spread',
  'exposed',
  'place',
  'anchor',
  'flee',
  'siblingDeath',
  'bodyHpWeight',
  'bodyDeathCost',
  'leash',
];

/** Герои пула вместе с эталоном: у каждого в наборе все 120 ключей. */
export const GENOME_HEROES = ['dorothy', 'ifrit', 'anubis', 'snow-queen', 'eva', 'medusa'];

/**
 * Три ветки `greedy` зависят от ситуации (`canAttack`, `hand`), а в наборе — три разных числа:
 * `card` → `cardAttack`/`cardIdle`, `draw` → `drawStarving`/`drawAttack`/`drawIdle`.
 */
const BRANCHES = {
  cardAttack: { canAttack: true, hand: 3 },
  cardIdle: { canAttack: false, hand: 3 },
  drawStarving: { canAttack: false, hand: 1 },
  drawAttack: { canAttack: true, hand: 3 },
  drawIdle: { canAttack: false, hand: 3 },
};

/**
 * Чистая проекция: `raw` — функция «ситуация → веса» (база плюс профиль героя, если он есть).
 * Ничего не читает из политики, поэтому вызывать её можно и во время инициализации `policy.js`.
 */
export const projectHero = raw => {
  const base = raw({ hand: 3, canDraw: true });
  const genes = {};
  for (const key of HERO_KEYS) {
    if (key === 'cardAttack' || key === 'cardIdle') {
      genes[key] = Number(raw(BRANCHES[key]).card) || 0;
      continue;
    }
    if (key === 'drawStarving' || key === 'drawAttack' || key === 'drawIdle') {
      genes[key] = Number(raw(BRANCHES[key]).draw) || 0;
      continue;
    }
    const value = Number(base[key]);
    genes[key] = Number.isFinite(value) ? value : 0;
  }
  return genes;
};

/**
 * Наборы тел. Пока не подключены (роль — фаза 4, M6): тела ходят по набору героя.
 * Числа — из `.docs/bot-genes/{toto,ash,amat,crow,harpy}-genes.md`.
 */
export const BODY_GENES = {
  'toto': {
    step: 8,
    stepCloser: 6,
    stepAway: 7,
    hold: 4,
    guard: 3,
    guardFloor: 1,
    foeguard: 1.5,
    foeroom: 1,
    foeterrain: 1,
    spread: 0,
    exposed: 2.5,
    place: 2,
    anchor: 1,
    flee: 1,
    siblingDeath: 0,
    bodyHpWeight: 1,
    bodyDeathCost: 1,
    leash: 0,
  },
  'ash': {
    step: 8,
    stepCloser: 8,
    stepAway: 1.5,
    hold: 4.5,
    guard: 6,
    guardFloor: 2,
    foeguard: 2,
    foeroom: 1.5,
    foeterrain: 0,
    spread: 1.5,
    exposed: 0.75,
    place: 2,
    anchor: 0,
    flee: 0,
    siblingDeath: 1,
    bodyHpWeight: 1,
    bodyDeathCost: 0.5,
    leash: 0,
  },
  'amat': {
    step: 8,
    stepCloser: 8,
    stepAway: 3,
    hold: 4.5,
    guard: 6,
    guardFloor: 2,
    foeguard: 2,
    foeroom: 1,
    foeterrain: 1,
    spread: 0,
    exposed: 3.5,
    place: 2,
    anchor: 0,
    flee: 1,
    siblingDeath: 0,
    bodyHpWeight: 1.5,
    bodyDeathCost: 2.5,
    leash: 0,
  },
  'crow': {
    step: 8,
    stepCloser: 8,
    stepAway: 4,
    hold: 4,
    guard: 5,
    guardFloor: 2,
    foeguard: 2,
    foeroom: 1.5,
    foeterrain: 1,
    spread: 1.5,
    exposed: 1.5,
    place: 2,
    anchor: 0,
    flee: 1,
    siblingDeath: 1,
    bodyHpWeight: 0.75,
    bodyDeathCost: 0.5,
    leash: 0,
  },
  'harpies': {
    step: 8,
    stepCloser: 8,
    stepAway: 4,
    hold: 4,
    guard: 5,
    guardFloor: 2,
    foeguard: 2,
    foeroom: 1.5,
    foeterrain: 1,
    spread: 1.5,
    exposed: 1.5,
    place: 2,
    anchor: 0,
    flee: 0.5,
    siblingDeath: 1,
    bodyHpWeight: 0.5,
    bodyDeathCost: 0.45,
    leash: 0,
  },
};

/** Набор тела по группе. Неизвестная группа падает громко, а не молча. */
export const bodyGenesOf = group => {
  const genes = BODY_GENES[group];
  if (genes == null) throw new Error(`genome: нет набора тела «${group}»`);
  return genes;
};

/**
 * Роль действующего бойца: герой — `hero`, тело — `body:<группа>`. Группа — то, чем боец записан в паке
 * (`toto`, `ash`, `amat`, `crow`, `harpies`). Показывется в `situation`, а решение «брать ли набор тела»
 * принимает M6 — сам по себе вызов роли поведение не меняет.
 */
export const roleOf = fighter =>
  String(fighter?.type) === 'hero'
    ? 'hero'
    : `body:${String(fighter?.group ?? fighter?.id ?? '')}`;

/** Полнота набора: все ключи схемы, без лишних. Возвращает список проблем (пустой — набор верный). */
export const genomeProblems = (genes, keys) => {
  if (genes == null) return ['набора нет'];
  const problems = [];
  const missing = keys.filter(key => !(key in genes));
  const extra = Object.keys(genes).filter(key => !keys.includes(key));
  if (missing.length > 0) problems.push(`нет ключей: ${missing.join(', ')}`);
  if (extra.length > 0) problems.push(`лишние ключи: ${extra.join(', ')}`);
  for (const key of keys) {
    const value = genes[key];
    if (!Number.isFinite(value)) problems.push(`${key}: не число (${value})`);
    else if (value < 0) problems.push(`${key}: отрицательное (${value})`);
  }
  return problems;
};
