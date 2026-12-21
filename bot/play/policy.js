/**
 * Политики бота: как он выбирает действие из тех, что предлагает движок.
 *
 * - `random` — веса фаззинга: атаки чуть охотнее прочего, но в целом бот ходит наугад. Он лезет в редкие
 *   ветки карт и именно он приносит находки, поэтому остаётся отдельной политикой.
 * - `greedy` — осмысленная игра: защищается картой вместо паса, подходит на дистанцию удара, держит
 *   выгодную дистанцию, встаёт на свою стихию и не крутит колоду на исходе. Скрытых данных не читает —
 *   только то, что даёт `runUi` (своя рука, чужие бойцы на поле) и содержимое **своих** карт
 *   (`bot/play/cards.js`), поэтому его метрики честные: он не знает ни чужой руки, ни закрытой карты атаки.
 * - `cards` — тот же жадный без признаков позиции и усталости (эталон этапа §13–§14), `economy` — без
 *   признаков карты и свойства (§12), `basic` — вообще без признаков (§10). Эталоны заморожены: по ним
 *   видно вклад каждого следующего этапа.
 *
 * Политика — это **веса, а не код**: `actionsFor` (`bot/play/duel.js`) перечисляет легальные действия движка,
 * а политика решает, какое из них вероятнее. Обучение бота будет менять этот вектор, а не граф игры
 * (`TODO`, «ИИ и обучение ботов»).
 *
 * Ключи весов:
 * - обычный ход: `attack` (карта атаки/гибрид), `card` (прочая карта), `draw` (объявить перемещение и
 *   добрать), `pass`;
 * - окно перемещения: `step` (шаг, с которого бьёшь), `stepCloser` (шаг, сокращающий дистанцию),
 *   `stepAway` (шаг из-под удара, когда мы достаём дальше врага), `stepIdle` (шаг в никуда;
 *   **вес 0 значит «не предлагаем»** — иначе бот топчется и партия не заканчивается), `movePass`
 *   (закончить, когда есть куда идти), `movePassIdle` (закончить, когда идти некуда — иначе бот ходит
 *   туда-обратно), `hold` (премия за то, чтобы остаться на выгодной позиции или на своей стихии);
 * - фаза защиты: `defend` (карта защиты), `defendPass` (пас);
 * - окна выбора: `pick` (цель, вариант свойства, боец), `cardCost` (жадность на трату карты),
 *   `finish`/`heroTarget`/`target` (вес цели: добить / герой / прочий боец);
 * - ценность карты и свойства: `cardValue` (насколько важнее сила карты в бою), `option` (базовый вес
 *   варианта свойства), `optionCost` (штраф за трату ресурса в свойстве) и `condition` (сколько веса
 *   платят за обещанную правилами карты пользу: «Погребальный звон» — 6 при покое). Ноль отключает
 *   оценку: так `random` не теряет покрытие, а эталоны остаются без этих признаков;
 * - позиция и усталость: `terrain` (шаг на свою стихию из паспорта героя) и `fatigue` (не крутить
 *   колоду, когда до истощения близко). Ноль — эталонное поведение;
 * - признаки поля с **той стороны** (`contact`, `foeterrain`, `foeguard`, `foeroom`, `flee`): опасная
 *   дистанция, клетка чужой стихии, путь чужого героя к моему дешёвому бойцу, закрытый выход, отход в тыл;
 * - скрытое и отложенное (`cancel`, `defer`, `estimate`, `scales`): вероятность отмены в чужой руке,
 *   цена раннего розыгрыша, распределение чужого усиления и свойств по остатку колоды.
 *
 * Признаки, а не только числа: политика смотрит на **свою руку** (`hand`, `canDraw`) и на **открытое
 * состояние чужих бойцов** (здоровье, тип). Скрытого она по-прежнему не видит: ни чужой руки, ни
 * закрытой карты атаки.
 */
import { profileOf } from './hero-profiles.js';
import { projectHero, bodyGenesOf } from './genome.js';
import { CHAMPION_GENES } from './genome-champions.js';

/**
 * Основа «жадного»: числа этапа §12–§14 (рука, добор, цена карты, сила карты в бою, свойства, цель).
 * Признаки позиции и усталости включаются отдельно — так эталон `cards` остаётся ровно прежним жадным.
 */
const greedyBase = ({ canAttack = false, hand = 3, canDraw = true } = {}) => {
  const starving = canDraw && hand <= 1;
  // `BOT_EFFECT_WORTH=0` выключает оценку эффектов: так меряется её вклад (до/после) без правок кода
  const effectGene =
    typeof process !== 'undefined' && process?.env?.BOT_EFFECT_WORTH === '0' ? 0 : 1.5;
  return {
    attack: 10,
    card: canAttack ? 3 : 5,
    // эффектная карта: вес растёт на обещанную пользу (`bot/play/cards.js: effectWorth` — сколько
    // свойство сделает именно в этой позиции), а карта без единого сработавшего правила получает 0 —
    // вето, как у «шага в никуда». Ноль гена отключает оценку: эталоны `basic`/`economy` и роллаут
    // поиска играют по одному весу на все карты, поэтому невзвешенные карты из игры не выпадают.
    effect: effectGene,
    draw: starving ? 16 : canAttack ? 1 : 8,
    pass: 1,
    step: 8,
    stepCloser: 6,
    stepIdle: 0,
    movePass: 1,
    movePassIdle: 10,
    defend: 6,
    defendPass: 1,
    pick: 1,
    // окно усиления/сброса: сильные карты берегутся (вес падает с ростом бонуса)
    cardCost: 6,
    // карта как запас колоды: тонкая колода делает каждую трату дороже (`keepPrice`, m02166)
    keep: 1,
    // бой: сила карты, добор раненого и цена свойства
    cardValue: 1.5,
    option: 1,
    optionCost: 1,
    // цель: раненого добивают, герой важнее помощника
    finish: 12,
    heroTarget: 6,
    target: 2,
    // добивание тела: обычный помощник с 2 hp не стоит карты с запасом, важный (Амат, ворона) — стоит
    finishBody: 1,
    /**
     * Перерасход по телу: во сколько раз строже штраф за «урон сверх здоровья» у помощника (героя не
     * касается — у него запас, и лишний урон всё равно идёт в победу). Так «карта 7 в ворону с 2 hp»
     * перестаёт выигрывать у удара по герою (жалоба владельца, замер §75).
     */
    overkill: 2,
    // позиция тела: шаг на клетку, которая перекрывает путь к моему герою, и штраф за подставу под удар
    guard: 3,
    // потолок премии за перекрытие у шага «в никуда»: встать в коридор — тоже ход, хотя дистанция не
    // меняется. Без него блокер физически не мог занять место: шаг без смены дистанции весит 0
    guardFloor: 1,
    exposed: 2.5,
    // защита тела: карту тратят на спасение помощника, только если он важен герою (Амат, ворона)
    defendBody: 0.85,
    // телепорт и обмен — не шаг: путь не тратится, поэтому позиция в той же шкале, но со своей ценой.
    // `teleport` — шаг, срезанный переносом (за каждый сэкономленный шаг); `swap` — обмен бойцов
    // местами (умение Дороти, «Тото отвлекает»); `banish` — чужой перенос: врага выгодно ставить под
    // мои удары и подальше от своих (m02358)
    teleport: 1.5,
    swap: 1,
    // обмен «герой дороже помощника»: прирост позиции взвешивается по типу бойца (Дороти)
    swapHero: 2.5,
    swapBody: 0.5,
    // танковая часть обмена и экстренный выход (M6): по умолчанию выключены, сиды — в профиле героя
    swapThreat: 0,
    swapEmergency: 0,
    banish: 1,
    // модель урона и цены действия (M5): единица урона, скачок за снятие, цена действия и её предел
    damageHp: 2,
    damageKill: 2.5,
    actionValue: 3,
    actionMarginal: 0,
    // рука и запас защит (M7): цель запаса и отношение к нему, гибкость гибрида, мёртвая карта
    reserveTarget: 3,
    reserveLow: 0,
    reserveHigh: 0,
    reservePreserve: 0,
    hybridFlex: 1,
    hybridSpend: 0,
    deadCardDisposal: 0,
    // каталог M7c: сброс чужой карты, зона контроля, чужое выселение на мою землю, снятие защиты
    discardWorth: 1,
    areaControl: 0,
    banishToTerrain: 0,
    defenseStrip: 1,
    // подготовка под карту из руки (M7): сила подготовки и вес каждого вида позиционного условия
    handSetup: 0,
    setupAdjacent: 2,
    setupSameArea: 2,
    setupTargetTerrain: 2,
    // план Б без Тото (M8): множители к защите, добору и атаке; 0 — режим выключен
    noTotoDefense: 0,
    noTotoDraw: 0,
    noTotoAggression: 0,
  };
};

/** Признаки позиции и усталости выключены: эталон замеров §13–§14. */
const NO_POSITION = {
  stepAway: 0,
  hold: 0,
  terrain: 0,
  fatigue: 0,
  guard: 0,
  guardFloor: 0,
  exposed: 0,
  defendBody: 0,
  teleport: 0,
  swap: 0,
  banish: 0,
};

/** Признаки позиции самой жадной политики: набор героя строится уже вместе с ними. */
const GREEDY_POSITION = { stepAway: 7, hold: 4, terrain: 5, fatigue: 1 };

/** Герои с набором: пул и эталон. */
export const GENOME_HEROES = ['dorothy', 'ifrit', 'anubis', 'snow-queen', 'eva', 'medusa'];

/**
 * Наборы героев: **база плюс профиль**, разложенные по ключам схемы (`genome.js: projectHero`), плюс
 * принятые эволюционные чемпионы (`genome-champions.js`). Собираются один раз при загрузке: профиль —
 * тоже гены, и держать его отдельным слоем на каждый вызов незачем. Порядок наложения: база → позиция
 * жадной → профиль героя → принятый чемпион.
 */
const rawOfHero = heroId => situation => {
  const raw = { ...greedyBase(situation), ...GREEDY_POSITION };
  const profile = profileOf(heroId);
  return profile == null ? raw : { ...raw, ...profile };
};

export const HERO_GENES = Object.fromEntries(
  GENOME_HEROES.map(heroId => [
    heroId,
    { ...projectHero(rawOfHero(heroId)), ...(CHAMPION_GENES[heroId] ?? {}) },
  ]),
);

/**
 * **Оверрайд генома** для эволюции и замеров кандидата: набор героя (`heroId`) или тела
 * (`body:<группа>`), положенный поверх `HERO_GENES`. Меняет и `weightsFor`, и `genesOf` (карты/решения),
 * поэтому кандидат ведёт себя как отдельная особь без правок исходного набора; `BOT_GENE_*` остаётся
 * сильнее (замер одного гена), сброс — `clearBotGenomes`. В браузере оверрайдов нет: там живой набор с
 * принятыми чемпионами.
 */
const genomeOverrides = new Map();

export const setBotGenome = (key, genes) => {
  const id = String(key);
  if (genes == null) {
    genomeOverrides.delete(id);
    return;
  }
  genomeOverrides.set(id, { ...genes });
};

export const clearBotGenomes = () => genomeOverrides.clear();

const heroOverride = heroId => genomeOverrides.get(String(heroId));
const bodyOverride = group => genomeOverrides.get(`body:${String(group)}`);

/**
 * Какие ключи у героя были **в базе и профиле**: только они попадают в рабочие веса. Схема шире — в ней
 * есть гены будущих механизмов, и нулевой ключ, которого раньше не было, не должен подменять значение по
 * умолчанию (`weights?.place ?? 1`): ноль вместо «не задано» менял бы расстановку у всех героев.
 */
const rawKeysOf = heroId =>
  new Set([
    ...Object.keys({ ...greedyBase({}), ...GREEDY_POSITION }),
    ...Object.keys(profileOf(heroId) ?? {}),
    'cardAttack',
    'cardIdle',
    'drawStarving',
    'drawAttack',
    'drawIdle',
  ]);

const HERO_RAW_KEYS = Object.fromEntries(GENOME_HEROES.map(heroId => [heroId, rawKeysOf(heroId)]));

/** Ситуационные ветки набора: `card`, `draw` и надбавка `drawShort` к добору. */
const fromSet = (genes, situation) => {
  // `pick` и `stepIdle` — не гены, а единицы базы: первый задаёт вес любого клика, второй запрещает
  // топтание. Держим их константами рядом с набором, чтобы вес не терялся при сборке из схемы.
  const weights = { pick: 1, stepIdle: 0 };
  for (const [key, value] of Object.entries(genes)) {
    if (value !== 0) weights[key] = value;
  }
  const raw = HERO_RAW_KEYS[situation?.heroId];
  if (raw != null) {
    for (const key of raw) {
      if (Object.hasOwn(genes, key)) weights[key] = genes[key];
    }
  }
  const canAttack = situation?.canAttack === true;
  const hand = Number(situation?.hand) || 0;
  const canDraw = situation?.canDraw !== false;
  weights.card = canAttack ? genes.cardAttack : genes.cardIdle;
  weights.draw = canDraw && hand <= 1 ? genes.drawStarving : canAttack ? genes.drawAttack : genes.drawIdle;
  const extra = Number(situation?.actionsLeft) || 0;
  // `drawShort` накладывает `applyProfile` в конце (для составных политик правило то же)
  return weights;
};

/** Веса героя из набора; без набора (тесты, незнакомый герой) — честная общая база. */
const heroSet = situation => {
  const id = situation?.heroId;
  const genes = id != null ? (heroOverride(id) ?? HERO_GENES[id]) : null;
  return genes == null ? { ...greedyBase(situation), ...GREEDY_POSITION } : fromSet(genes, situation);
};

/**
 * Набор по роли: `hero` — герой, `body:<группа>` — тело. Неизвестная роль падает громко: молча
 * подставить чужой набор значит потерять саму идею «у каждого своя рука».
 */
export const genesOf = (heroId, role = 'hero') => {
  if (role === 'hero') {
    const genes = heroOverride(heroId) ?? HERO_GENES[String(heroId)];
    if (genes == null) throw new Error(`genome: нет набора героя «${heroId}»`);
    return genes;
  }
  const group = String(role).startsWith('body:') ? String(role).slice(5) : null;
  if (group == null) throw new Error(`genome: неизвестная роль «${role}»`);
  return bodyOverride(group) ?? bodyGenesOf(group);
};

/**
 * Переключатели генов через переменные среды: `BOT_GENE_<ИМЯ>=0` выключает ген, `=число` задаёт его
 * значение. Нужно для замеров: вклад каждого гена меряется отдельно, без правок кода между прогонами
 * (тот же приём, что `BOT_EFFECT_WORTH`). Читается один раз на загрузку модуля — в браузере переменных
 * среды нет, там гены всегда проектные.
 */
const envGenes = {};
// имя гена и имя переменной сравниваются без регистра и подчёркиваний: `BOT_GENE_STEP_AWAY` и
// `BOT_GENE_STEPAWAY` задают `stepAway` — иначе в волнах нельзя было менять camelCase-гены без правок кода
const envKey = name => String(name).replace(/_/g, '').toLowerCase();
if (typeof process !== 'undefined' && process?.env) {
  for (const [name, value] of Object.entries(process.env)) {
    const found = /^BOT_GENE_([A-Z_]+)$/.exec(name);
    if (found == null) continue;
    const number = Number(value);
    if (Number.isFinite(number)) envGenes[envKey(found[1])] = number;
  }
}

/** Значение гена: переменная среды важнее проектного. */
export const gene = (name, fallback) =>
  envGenes[envKey(name)] != null ? envGenes[envKey(name)] : fallback;

/**
 * `BOT_GENE_HERO=<id>` ограничивает переопределения `BOT_GENE_*` одним героем: без него волна меняла
 * одноимённый ген у **обеих** сторон матрицы, и дельта мерила «все сразу», а не вклад героя.
 */
const onlyHero =
  typeof process !== 'undefined' && process?.env?.BOT_GENE_HERO
    ? String(process.env.BOT_GENE_HERO)
    : null;
const envAllowed = situation => onlyHero == null || String(situation?.heroId) === onlyHero;

/** Запас чужой колоды, с которого начинается «бомба истощения»: одну карту он доберёт и останется пустым. */
const BOMB_FUEL = 1;
/** Насколько бомба снимает тягу к размену (`attack`) и к сближению (`stepCloser`), и их полы: вес 0
 *  значит «вариант не предлагаем», а выключать бой целиком нельзя — добивать всё равно придётся. */
const BOMB_ATTACK = 0.4;
const BOMB_APPROACH = 0.5;
const BOMB_ATTACK_FLOOR = 0.25;
const BOMB_APPROACH_FLOOR = 0.2;
/** Насколько бомба поднимает отход (`stepAway`) и удержание позиции (`hold`): ищем, где встать. */
const BOMB_ESCAPE = 2;
const BOMB_HOLD = 1;

/**
 * **Бомба истощения**: у соперника колода кончается, поэтому каждый его *обязательный* добор — это
 * истощение (2 урона всем его бойцам, `rules.exhaustionDamage`). Бить его для этого не нужно: удар он
 * встретит картой защиты, а вот шаг к нам — маневром, то есть добором. Значит в этой фазе выгодно
 * держать дистанцию и не подставляться.
 *
 * Условия: его запас ≤ `BOMB_FUEL` **и** его колода тоньше нашей — иначе размен колодами мы проиграем
 * сами. Ген `BOT_GENE_BOMB=0` выключает.
 */
const bombPressure = ({ fuel = 0, rivalFuel = 0 } = {}) => {
  const power = gene('bomb', 1);
  if (!(power > 0)) return 0;
  const theirs = Number(rivalFuel);
  if (!Number.isFinite(theirs) || theirs > Math.max(0, gene('bombfuel', BOMB_FUEL))) return 0;
  if (theirs >= (Number(fuel) || 0)) return 0;

  return power;
};

export const policies = {
  /** Наугад: разброс весов от сида нужен, чтобы прогоны не были однообразными. */
  random: ({ style = 2 } = {}) => ({
    attack: 2 + style * 2,
    card: 6 - style,
    draw: 6 - style,
    pass: style,
    step: 3,
    stepCloser: 3,
    stepIdle: 0,
    movePass: 1,
    movePassIdle: 10,
    defend: 1,
    defendPass: 1,
    pick: 1,
    // случайный бот карты не оценивает: любая тратится одинаково охотно
    cardCost: 0,
    cardValue: 0,
    // свойства: все варианты равны — редкие ступени должны проверяться
    option: 0,
    optionCost: 0,
    finish: 1,
    heroTarget: 1,
    target: 1,
  }),

  /**
   * Осмысленная игра. Есть чем ударить — бьём; нет — идём сближаться (объявление перемещения тянет за
   * собой добор, поэтому «идти» и «добрать» — одно действие). В защите играем карту: пас всегда пропускает
   * весь урон, а карта защиты почти всегда его уменьшает.
   *
   * Экономика и карты — из `greedyBase`. Сверх неё два признака этого этапа:
   * - **позиция**: дальнобойный боец выходит из-под удара (`stepAway`), выгодная дистанция и своя стихия
   *   удерживаются (`hold`), шаг на стихию из паспорта получает премию (`terrain`);
   * - **усталость**: колода не перетасовывается, поэтому на исходе колоды добор — это будущие 2 урона
   *   истощения, и «маневр просто так» при полной руке невыгоден (`fatigue`).
   */
  greedy: situation => heroSet(situation),

  /**
   * Тот же жадный **без признаков позиции и усталости** — эталон этапа §13–§14: карты и свойства
   * оцениваются, а дистанция, стихия и запас колоды — нет. Нужен, чтобы замер §15 показывал вклад
   * именно новых признаков.
   */
  cards: situation => applyProfile({ ...heroSet(situation), ...NO_POSITION }, situation),

  /**
   * Жадный, который читает **свои же правила карты**: «Кара стража» — это 6, пока Анубис не
   * двигался, «Немой приговор» дороже при руке врага 2 и меньше, «Вдвоём не страшно» — 5 рядом со своим бойцом
   * (`bot/play/cards.js: cardPromise`, ген `condition` платит за обещанную пользу). Эталон замера — сам
   * `greedy`, у которого ген нулевой: так видно вклад именно условий, а не признаков (§20).
   */
  conditions: situation => ({ ...policies.greedy(situation), condition: 3 }),

  /**
   * Жадный, который **давит**: сильнее хочет драться и идти вперёд, меньше — крутить колоду.
   *
   * Нужен как кандидат против «отсиживания»: `greedy` может держать 50% и при этом тянуть партию до
   * истощения, потому что бой в его оценке — это «потерять карту и получить удар», а темп и добивание
   * он не считает. Здесь вес атаки выше, добор на сближении дешевле, а отступление выключено.
   * Эталон замера — сам `greedy`.
   */
  pressure: situation => {
    const base = greedyBase(situation);
    return applyProfile(
      {
        // давление считается от **сырой** базы: в наборе есть позиционные гены (`terrain`, `fatigue`),
        // которых у `pressure` раньше не было, и они сдвинули бы замер «давление против жадного»
        ...base,
        attack: base.attack * 1.3,
        draw: base.draw * 0.6,
        stepCloser: base.stepCloser * 1.4,
        stepAway: 0,
        hold: 0,
        pass: Math.max(0.5, base.pass * 0.5),
      },
      situation,
    );
  },

  /**
   * Жадный с **оценкой темпа**: идёт в размен, когда бой нужен, и не идёт, когда выгоднее тянуть.
   *
   * Часы партии — колода: она не перетасовывается, поэтому у кого она кончится раньше, тот получит
   * истощение (2 урона за добор на пустой колоде). Отсюда решение:
   * - **я впереди по колоде** (`fuel - rivalFuel > 0`) — время на моей стороне: размен невыгоден,
   *   потому что он тратит карты обеим сторонам, а истощение проиграет тот, у кого карт меньше;
   * - **я позади** — тянуть нельзя: каждый ход приближает моё истощение, значит давить и добивать;
   * - **равенство** — размен не решает, берём только то, что даёт добивание или урон без потерь.
   *
   * Кроме числа атаки сжимается кайт: `stepAway`/`hold` падают, `stepCloser` растёт, — иначе бот
   * отходит вместо того, чтобы идти в контакт. Эталон замера — сам `greedy` (`trade` — кандидат).
   */
  trade: situation => {
    const base = greedyBase(situation);
    // Позиционные гены берутся у жадной политики, а не у базы: в самой `greedyBase` их нет, и живой
    // предлагатель (`PROPOSER_POLICY`) оставался без кайта, удержания выгодной клетки, своей стихии и
    // цены добора — то есть шаг «из-под удара» и шаг «на свою землю» в перечисление не попадали вовсе
    // (вес 0 = «не предлагаем»). `BOT_GENE_POSITION=0` возвращает прежнее поведение.
    const sited = policies.greedy(situation);
    const position = gene('position', 1);
    const fuel = Number(situation?.fuel) || 0;
    const rivalFuel = Number(situation?.rivalFuel) || 0;
    const clock = Math.max(-1, Math.min(1, (fuel - rivalFuel) / 8));
    // впереди (clock > 0) — жить долго; позади (clock < 0) — давить; равенство — без надбавки
    const press = 1 + 1.2 * Math.max(0, -clock);
    const hold = 1 + 0.8 * Math.max(0, clock);
    // Бомба истощения: у соперника в колоде последняя карта, а у нас толще — тогда его следующий маневр
    // и есть добор на пустой колоде (2 урона всем его бойцам). Бой ему не даём: атака дешевеет, отход и
    // удержание дистанции дорожают — пусть тратит карту на шаг. `BOT_GENE_BOMB=0` выключает.
    // Запас передаётся **как есть**: неизвестный (нет числа) — это не «ноль карт», бомбы нет.
    const bomb = bombPressure({ fuel, rivalFuel: Number(situation?.rivalFuel) });
    return applyProfile(
      {
        ...sited,
      attack: base.attack * press * Math.max(BOMB_ATTACK_FLOOR, 1 - BOMB_ATTACK * bomb),
      stepCloser:
        base.stepCloser *
        (1 + 0.6 * Math.max(0, -clock)) *
        Math.max(BOMB_APPROACH_FLOOR, 1 - BOMB_APPROACH * bomb),
      draw: base.draw * (1 - 0.5 * Math.max(0, clock)),
      stepAway: sited.stepAway * 0.75 * hold * position * (1 + BOMB_ESCAPE * bomb),
      hold: sited.hold * hold * position * (1 + BOMB_HOLD * bomb),
      terrain: sited.terrain * position,
      fatigue: sited.fatigue * position,
      // сушка руки: при полной руке добор уходит в сброс, а не в игру (`drawWeight`)
      choke: gene('choke', 1),
      pass: Math.max(0.5, base.pass * (1 - 0.4 * Math.max(0, -clock))),
      // Оценка размена (§37): усиление карты сгорает вместе с ней (`tradeCost`), ответный удар
      // считается, если боец может его не пережить (`tradeRisk`), материал сторон сравнивается
      // (`tradeWound`), а на исходе колоды бездействие дороже атаки — порогом `tradeFuel` и плавным
      // ростом `tradeFuelSlope` (чем меньше доборов, тем дороже атака).
      tradeCost: 1,
      tradeRisk: 1,
      tradeWound: 0.5,
      tradeCards: 0.5,
      tradeRivalFuel: 0.5,
      tradeFuel: 3,
      tradeFuelSlope: 0.4,
      // Темп затянувшегося хода (§43): замер на сидах 21001…21060 дал 54% и с геном, и без него —
      // добавка не видна, поэтому ген оставлен нулевым: механизм есть, включается числом, но
      // в живую политику не входит.
      tempo: 0,
      tempoRound: 20,
      // Ясность правил (§43): механизмы добавлены и измерены, но вклад каждого — **ноль**. Замер
      // (сиды 21001…21060 и 26001…26120, по 7 200–14 400 партий на вариант): с генами и без них —
      // 54–55% в пределах шума; единственный минус — `actionSecond` (53%). Причина: веса политики
      // тонут в оценке поиска. Гены оставлены нулевыми как настроенные механизмы для замеров
      // через `BOT_GENE_<ИМЯ>`.
      initiative: 0,
      lastAction: 0,
      actionSecond: 0,
      deal: 0,
      dealRound: 15,
      focus: 0,
      focusLow: 5,
      // Условия карт в **живом** предлагателе (`.docs/bot-strategies.md`, «Стратегии по героям»).
      // До §74 ген был нулевым у всех политик рантайма: «Погребальный звон» бил 3 вместо 6, пороги
      // «Искажение истины»/«Оцепенения»/«Ледяное копьё» не отличались, условия Дороти не работали. Обещание карты
      // считается в предлагателе (один раз на решение), роллаут остаётся без него — там цена иная.
      condition: gene('condition', 3),
      // Отмены по остатку чужой колоды (п. 6): обещанная польза карты гасится вероятностью, что у
      // соперника в руке есть отмена (`counting.js: cancelRiskOf`), а своя отмена не уходит на защиту
      // от слабого удара (`defenseWeight`).
      cancel: gene('cancel', 1),
      // Опасная дистанция без атаки (п. 7): шаг в контакт, из которого не бьёшь, дешевеет.
      contact: gene('contact', 1),
      // Чужая стихия и перекрытие пути чужого героя к моим дешёвым бойцам (п. 2 «б»).
      foeterrain: gene('foeterrain', 1),
      foeguard: gene('foeguard', 1),
      // Теснота вокруг чужого героя (п. 8): шаг, закрывающий ему выход, стоит премии.
      foeroom: gene('foeroom', 1),
      // Приговорённый важный помощник уходит в тыл (Амат, ворона): шаг **от** врага получает премию.
      flee: gene('flee', 1),
      // Выбор карты из чужой руки: брать самую дорогую для соперника, а не первую (Снежная королева).
      foecard: gene('foecard', 1),
      // Карта с `noReturn` («Зал суда») уходит из партии навсегда — ранняя трата дороже напечатанной.
      noreturn: gene('noreturn', 1),
      // Последнего духа не жгут: пока он жив, работают ступени пака (Ифрит).
      lastspirit: gene('lastspirit', 1),
      // Окно **способности** оценивается по её правилам `picked`: плата бойцом против того, что окно даёт
      // (Ифрит: дух за дополнительное действие). Без гена окно стоит как один клик.
      skillpick: gene('skillpick', 1),
      // Расстановка ставит тела на подходы к своему герою (`placementWeight`), а не «куда попало».
      place: gene('place', 1),
      // Обещание ветки `picked` (урон, толчок, добор в момент выбора) — «Ожог», «Распутье».
      picked: gene('picked', 1),
      // Сброс карты в колоду — это счётчик ресурса: у Снежной королевы он роняет порог осколков.
      resonance: gene('resonance', 1),
      // Прибавка за номер действия (`AP { action }`): объявлять карту раньше её окна — потеря обещания.
      defer: gene('defer', 1),
      },
      situation,
    );
  },

  /**
   * Доигрывающая политика для поиска. **Множителя атаки больше нет** (фаза 2, `.docs/bot-genes/genes-design.md` §2):
   * агрессивность роллаута — это `attack` набора героя, иначе эволюция двигала бы два числа про одну ось,
   * а фитнес считался бы сквозь смещённую симуляцию. Замер: без `×3` партии короче (медиана 163 → 138),
   * истощений нет, победы не падают.
   *
   * Остались только темп и позиция: добор дешевле, пас дешевле, а `stepAway`/`hold`/`terrain`/`fatigue`
   * берутся у набора героя (`rolloutpos` — выключатель для замера).
   */
  aggressive: situation => {
    const base = greedyBase(situation);
    const sited = policies.greedy(situation);
    const position = gene('rolloutpos', 1);
    return applyProfile(
      {
        // агрессивность роллаута — это `attack` набора героя, без множителя: второй руль на ту же ось
        // заставлял эволюцию оптимизировать «силу при агрессивной симуляции», а не силу бота (§2, фаза 2)
        ...sited,
        attack: Number(sited.attack) || Number(base.attack) || 0,
        draw: Math.max(1, base.draw * 0.5),
        stepAway: sited.stepAway * 0.75 * position,
        hold: sited.hold * position,
        terrain: sited.terrain * position,
        fatigue: sited.fatigue * position,
        pass: Math.max(0.5, base.pass * 0.5),
      },
      situation,
    );
  },

  /**
   * Маркер поиска: веса — как у `greedy` (по ним `actionsFor` перечисляет варианты), а сам выбор делает
   * `bot/play/search.js` — плоский MCTS с детерминизацией. В списке политик он нужен, чтобы `--policy=search`
   * работал в прогонах и матрице, а эталоны оставались сравнимыми.
   */
  search: situation => greedyBase(situation),

  /**
   * Тот же поиск, но с **обученной** оценкой листа (`bot/play/value.js`, веса из `bot/play/value-weights.js`).
   * Отдельное имя нужно, чтобы две оценки можно было сравнить напрямую: `--policy=net --policy-b=search`.
   */
  net: situation => greedyBase(situation),

  /**
   * Поиск, у которого лист считается **весами пары** из артефакта матчапов (`bot/play/matchups.json`,
   * зеркало — `bot/play/matchup-weights.js`): как мой герой играет против этого соперника. Пары в артефакте
   * нет — лист считается ручной формулой (`bot/play/search.js: evaluate`).
   */
  matchup: situation => greedyBase(situation),

  /**
   * Поиск с **прежней** ручной формулой листа (§16: здоровье героя, здоровье команды, запас колоды) —
   * эталон §21: `search` против `plain` показывает вклад ресурса, помощников и покоя в оценку листа.
   */
  plain: situation => greedyBase(situation),

  /**
   * Поиск с **геометрией в листе** (§29): та же ручная формула плюс угроза герою, давление на чужого
   * героя и прикрытие своими бойцами (`bot/play/search.js: leafScorePosition`). Отдельное имя нужно,
   * чтобы измерить вклад именно геометрии: `--policy=position --policy-b=search` — те же сиды и бюджет.
   */
  position: situation => greedyBase(situation),

  /**
   * Поиск, который думает **ход целиком**: доигрывание идёт не до предела глубины, а до конца моего
   * хода (и ответа соперника), и оценка берётся на этой границе (`bot/play/search.js: rolloutScore`,
   * `turnEnd`/`replyTurn`). Числа — как у `greedy`; отличается только то, где ставится лист. Отдельное
   * имя нужно, чтобы сравнивать с обычным поиском: `--policy=turn --policy-b=search`.
   */
  turn: situation => greedyBase(situation),

  /**
   * План на ход: вариантами решения становятся **цепочки своих действий** до конца хода, а не отдельные
   * действия (`bot/play/plan.js`). Веса — как у `greedy`: ими задаётся порядок и отбор вариантов внутри
   * цепочки, а саму цепочку выбирает планировщик. Отдельное имя нужно, чтобы сравнивать план с поиском
   * одного действия: `--policy=chain --policy-b=search` — те же сиды и тот же бюджет.
   */
  chain: situation => greedyBase(situation),

  /**
   * Поиск с **парной переоценкой корня** (§52): то же перечисление и тот же лист, что у `search`, но
   * решение корня уточняется оценкой всех раскрытых вариантов **в одних мирах**
   * (`bot/play/search.js: pairedRootValues`). Отдельное имя нужно для честного матча: настройка среды
   * `SEARCH_PAIRED` задала бы механизм **обеим** сторонам, и сравнивать было бы нечего.
   */
  spair: situation => greedyBase(situation),

  /**
   * Поиск с **кэшем повторных миров** (§53): тот же лист и то же перечисление, что у `search`, но
   * повторно встреченный мир корня не доигрывается заново, а берёт уже посчитанную оценку
   * (`bot/play/search.js: repeats`). Отдельное имя — для честного матча «с кэшем против без».
   */
  srep: situation => greedyBase(situation),

  /**
   * Поиск со **схлопыванием одинаковых вариантов** (§53): если два хода ведут в одно состояние (три
   * одинаковые гарпии шагают на ту же клетку), у корня остаётся один узел, а не два, — визиты не делятся
   * между неразличимыми записями. Отдельное имя — для честного матча «со схлопыванием против без».
   */
  sdedup: situation => greedyBase(situation),

  /**
   * Поиск на **пуле миров** (§54): миры набираются один раз на решение и берутся по кругу, поэтому на
   * каждый мир приходится много доигрываний, а разница между вариантами корня не тонет в разнице чужих
   * рук. Отдельное имя — для честного матча «с пулом против без».
   */
  sworld: situation => greedyBase(situation),

  /**
   * Жадный **без признаков карты и свойства** — эталон этапа §12: рука, добор, цена карты и выбор цели
   * есть, а силу карты в бою и варианты свойств политика не оценивает. Нужен, чтобы замер нового этапа
   * (§13) показывал вклад именно новых признаков.
   */
  economy: ({ canAttack = false, hand = 3, canDraw = true } = {}) => {
    const starving = canDraw && hand <= 1;
    return {
      attack: 10,
      card: canAttack ? 3 : 5,
      draw: starving ? 16 : canAttack ? 1 : 8,
      pass: 1,
      step: 8,
      stepCloser: 6,
      stepIdle: 0,
      movePass: 1,
      movePassIdle: 10,
      defend: 6,
      defendPass: 1,
      pick: 1,
      cardCost: 6,
      cardValue: 0,
      option: 0,
      optionCost: 0,
      finish: 12,
      heroTarget: 6,
      target: 2,
    };
  },

  /**
   * Тот же жадный, но **без признаков вообще**: рука, ценность карты, свойства и выбор цели не
   * учитываются. Эталон первого замера (`.docs/hero-balance.md` §12): сравнение `greedy` против `basic`
   * показывает, что дали все признаки вместе.
   */
  basic: ({ canAttack = false } = {}) => ({
    attack: 10,
    card: canAttack ? 3 : 5,
    draw: canAttack ? 1 : 8,
    pass: 1,
    step: 8,
    stepCloser: 6,
    stepIdle: 0,
    movePass: 1,
    movePassIdle: 10,
    defend: 6,
    defendPass: 1,
    pick: 1,
    cardCost: 0,
    cardValue: 0,
    option: 0,
    optionCost: 0,
    finish: 1,
    heroTarget: 1,
    target: 1,
  }),
};

/** Имена политик — для флагов CLI и сообщений об ошибке. */
export const policyNames = Object.keys(policies);

/**
 * Переопределения `BOT_GENE_*` поверх готовых весов: ген, который есть в наборе, получает значение из
 * среды. Так волна меряет **любой** ключ набора, а не только профильный (`applyProfile` перекрывает
 * только ключи пака). Без переменных среды объект возвращается как есть.
 */
const withEnvGenes = (weights, situation) => {
  if (!envAllowed(situation)) return weights;
  let next = null;
  for (const name of Object.keys(weights)) {
    const value = envGenes[envKey(name)];
    if (value == null) continue;
    if (next == null) next = { ...weights };
    next[name] = value;
  }
  return next ?? weights;
};

/**
 * Замороженные эталоны и фаззер: принятые чемпионы к ним не применяются, иначе `cards` перестаёт быть
 * «жадным без позиции», а `economy`/`basic`/`random` — прежними этапами. Явный оверрайд кандидата
 * (`setBotGenome`) по-прежнему сильнее и применяется к любому имени.
 */
const FROZEN_CHAMPION_POLICIES = new Set(['random', 'cards', 'economy', 'basic']);

/**
 * Оверрайд генома героя поверх профиля: полный набор уже применён в `heroSet`, но профиль и составные
 * политики могли переписать часть ключей — здесь кандидат возвращает свои числа. Без оверрайда тем же
 * слоем идут принятые чемпионы (`CHAMPION_GENES`), поэтому они перебивают профиль, но не `BOT_GENE_*`;
 * эталоны из `FROZEN_CHAMPION_POLICIES` их не получают. Ключи, которых нет в весах, не появляются (их
 * читают через `genesOf`).
 */
const withGenome = (weights, situation, champions = true) => {
  const id = situation?.heroId;
  const genes =
    id == null ? null : (heroOverride(id) ?? (champions ? CHAMPION_GENES[id] : null));
  if (genes == null) return weights;
  let next = null;
  for (const [name, value] of Object.entries(genes)) {
    if (!(name in weights)) continue;
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) continue;
    if (next == null) next = { ...weights };
    next[name] = numeric;
  }
  return next ?? weights;
};

/**
 * Веса политики по имени, готовому объекту весов или функции от ситуации (так тюнер проверяет
 * кандидатов). Неизвестное имя — ошибка: молча подставлять `random` нельзя, иначе опечатка в флаге
 * тихо меняет смысл метрик.
 */
export const weightsFor = (policy, situation = {}) => {
  // Порядок: политика → профиль → оверрайд генома/чемпион → env-гены → план Б → матчап → тело. Оверрайд
  // должен перебить профиль, но не замер `BOT_GENE_*`; тело (роль) берёт свой набор последним.
  const useChampions =
    typeof policy !== 'string' || !FROZEN_CHAMPION_POLICIES.has(policy);
  const wrapped = weights =>
    withBody(
      withMatchup(
        withPlanB(
          withEnvGenes(withGenome(weights, situation, useChampions), situation),
          situation,
        ),
        situation,
      ),
      situation,
    );
  const prepared = weights => wrapped(applyProfile(weights, situation));
  if (typeof policy === 'function') return prepared(policy(situation));
  if (policy != null && typeof policy === 'object') return prepared(policy);
  const factory = policies[policy ?? 'random'];
  if (!factory) {
    throw new Error(`политика "${policy}" (нужны ${policyNames.join(' | ')})`);
  }
  return prepared(factory(situation));
};

/**
 * План Б без Тото (M8): тело с группой `toto` погибло — обмен через всю карту недоступен, и игра меняет
 * характер: защита картой дороже, добор дешевле (колода без пяти копий), атака осторожнее. Множители —
 * из набора героя, решение «включать ли» принимает `decide.js` по состоянию и кладёт в `situation.planB`.
 */
const withPlanB = (weights, situation) => {
  const plan = situation?.planB;
  if (plan == null) return weights;
  const next = { ...weights };
  if (plan.defense > 0) next.defend = (Number(next.defend) || 0) * (1 + plan.defense);
  if (plan.draw > 0) next.draw = (Number(next.draw) || 0) * (1 + plan.draw);
  if (plan.aggression > 0) {
    next.attack = (Number(next.attack) || 0) * Math.max(0.2, 1 - plan.aggression);
  }
  return next;
};

/** Против дальника сближение пешком дешевеет, а перенос и обмен дорожают (M9). */
const KITE_CLOSER = 0.5;
const TELEPORT_RANGED = 1.5;
const SWAP_RANGED = 1.3;
const SWAP_FROZEN = 0.5;
/** Соперник наказывает широкую руку (читает её, режет лимит): добор дешевле, рука держится ниже. */
const HAND_PRESSURE_DRAW = 0.65;
/** Рой и лечение: тело — материал, добивание важнее темпа. */
const SWARM_FINISH = 1.25;
const HEAL_FINISH = 1.2;
/** Статусы (ослепление, заморозка): запас защиты дороже. */
const STATUS_RESERVE = 1.2;

/**
 * Матчап-множители (M9): против дальника бот не идёт в его дистанцию пешком — сближается переносом и
 * обменом. Заморозка запрещает перенос и обмен (`forbids: ['move','teleport']`), поэтому обмен под ней
 * дешевеет — **кроме паков, чей обмен объявлен с `ignoreForbids`** (умение Дороти: «никакие запреты на
 * телепортацию на него не действуют»): там обмен остаётся рабочим и скидки не получает, иначе бот
 * недооценивал бы единственный доступный ему обмен (§89).
 *
 * С §83 профиль соперника берётся **из его пака** (`decide.js: threatOf`: досье плюс доза): давит на руку,
 * водит рой, лечит, раздаёт статусы. Меняются только ключи, которые у героя уже есть: `undefined` — это
 * «не задано», и подставлять туда число нельзя.
 */
const withMatchup = (weights, situation) => {
  const matchup = situation?.matchup;
  if (matchup == null) return weights;
  // слой выключается геном: `BOT_GENE_MATCHUP=0` — A/B «адаптер вкл/выкл» без правки файла
  if (!(Number(gene('matchup', 1)) > 0)) return weights;
  const next = { ...weights };
  const scale = (key, factor) => {
    const value = Number(next[key]);
    if (!Number.isFinite(value)) return;
    next[key] = value * factor;
  };
  if (matchup.ranged === true) {
    scale('stepCloser', KITE_CLOSER);
    scale('teleport', TELEPORT_RANGED);
    scale('swap', SWAP_RANGED);
  }
  if (matchup.frozen === true) {
    if (matchup.swapFree !== true) scale('swap', SWAP_FROZEN);
    scale('teleport', SWAP_FROZEN);
  }
  // дозы 0..1: одна копия угрозы — слабее, все на месте — полный множитель
  const doseOf = value => Math.max(0, Math.min(1, Number(value) || 0));
  const handPressure = doseOf(matchup.handPressure);
  const swarm = doseOf(matchup.swarm);
  const heal = doseOf(matchup.heal);
  const status = doseOf(matchup.status);
  if (handPressure > 0) scale('draw', 1 - (1 - HAND_PRESSURE_DRAW) * handPressure);
  if (swarm > 0) scale('finish', 1 + (SWARM_FINISH - 1) * swarm);
  if (heal > 0) scale('finish', 1 + (HEAL_FINISH - 1) * heal);
  if (status > 0) scale('reserveTarget', 1 + (STATUS_RESERVE - 1) * status);
  return next;
};

/**
 * Тело берёт свои числа из `BODY_GENES` (M6). Накладывается **после** политики и профиля: движение
 * помощника — отдельные 18 ключей (стена, отход, заслон), а всё остальное (рука, карты, цели) остаётся
 * от набора героя — тело карт не играет.
 */
const withBody = (weights, situation) => {
  const role = situation?.role == null ? '' : String(situation.role);
  if (!role.startsWith('body:')) return weights;
  let body = null;
  try {
    const group = role.slice(5);
    body = bodyOverride(group) ?? bodyGenesOf(group);
  } catch {
    return weights;
  }
  return body == null ? weights : { ...weights, ...body };
};

/** Надбавка к добору, когда действий больше, чем карт: лишнее действие — это тоже добор. */
const DRAW_SHORT_ACTIONS = 2;
const DRAW_SHORT_HAND = 2;

/**
 * **Профиль героя** (`bot/play/hero-profiles.js`): числа, которыми один пак переопределяет веса политики.
 * Накладывается после политики и до всех потребителей, поэтому работает и в `greedy`, и в `trade`.
 *
 * Переменная среды сильнее профиля: `BOT_GENE_<ИМЯ>` уже читается внутри весов и генов, а здесь она
 * перекрывает само значение профиля — так одиночный ген меряется без правки файла. Целиком профиль
 * снимается геном `BOT_GENE_PROFILE=0`: это и есть плечо замера «пак против общего случая».
 */
const applyProfile = (weights, situation) => {
  const override = situation?.heroId == null ? null : heroOverride(situation.heroId);
  if (gene('profile', 1) <= 0 && override == null) return weights;
  const profile = profileOf(situation?.heroId);
  if (profile == null && override == null) return weights;
  const merged = { ...weights };
  if (override == null) {
    for (const [name, value] of Object.entries(profile)) {
      if (name === 'drawShort') continue;
      const env = envGenes[envKey(name)];
      merged[name] = env != null && envAllowed(situation) ? env : Number(value);
    }
  }
  // лишнее действие обесценивает добор на сближении: рука пуста — добор из «пропуска» становится
  // топливом для этого действия (правило героя, а не общее: у остальных такая же ситуация тоже бывает,
  // но под их механики надбавка не мерялась)
  const drawShort = Number((override ?? profile)?.drawShort) || 0;
  const short = Number(situation?.hand) || 0;
  const extra = Number(situation?.actionsLeft) || 0;
  if (drawShort > 0 && short <= DRAW_SHORT_HAND && extra >= DRAW_SHORT_ACTIONS) {
    merged.draw = (Number(merged.draw) || 0) + drawShort;
  }

  return merged;
};

/**
 * Вес карты в окне, где карту **тратят** (усиление боя, вынужденный сброс): чем меньше бонус, тем
 * охотнее карта уходит — сильные берегутся на бой. `cardCost: 0` (политика `random`) отключает оценку:
 * все карты равны, чтобы фаззинг пробовал разные.
 *
 * `fuels` — карта кормит ресурс героя (метка осколка Снежной королевы): её сброс не трата, а вложение,
 * поэтому штрафа за бонус нет. Считается только политикой, которая сравнивает карты (`cardValue > 0`).
 *
 * `own` — своя механика карты (отмена, добор, лечение) в единицах оценки: она сгорает вместе с картой,
 * поэтому «отмену» и «добор» на усиление шага почти не сбрасывают (ген `stock`).
 */
export const cardCostWeight = (card, weights, { fuels = false, own = 0 } = {}) => {
  const cost = Number(weights?.cardCost) || 0;
  if (cost <= 0) return 1;
  if (fuels && Number(weights?.cardValue) > 0) return cost;
  const keep = gene('stock', 1) > 0 ? Math.max(0, Number(own) || 0) * STOCK_OWN : 0;
  return Math.max(1, cost - (Number(card?.bonus) || 0) - keep);
};

/**
 * **Усиление движения**: сколько стоит потратить карту на радиус (`SET_MOVEMENT bonus`). Сделка
 * `bonus × цена клетки` против `combatValue` карты: мёртвая карта (боец ушёл) объявить нельзя, её
 * `combatValue = 0`, поэтому она бустится всегда. `ranged` — враг бьёт дальше нас: догнать важнее, чем
 * сохранить карту (`boostchase`). Оба гена читаются через `BOT_GENE_*`, пока их нет в наборе.
 */
export const boostWeight = ({ bonus = 0, combat = 0, ranged = false } = {}) => {
  const power = Math.max(0, gene('boost', 1));
  if (power <= 0) return 0;
  const chase = ranged ? 1 + Math.max(0, gene('boostchase', 2)) : 1;
  const gain = Math.max(0, Number(bonus) || 0) * power * chase;
  return Math.max(0, gain - Math.max(0, Number(combat) || 0));
};

/**
 * Вес карты атаки: какой картой бить. Политика без оценки карты (`cardValue: 0`) все карты атаки
 * считает равными — так играют `random`, `basic` и замороженная `economy`.
 *
 * `average` — средняя сила карт атаки в **своей** колоде: премия берётся относительно неё, поэтому
 * базовый вес `attack` остаётся серединой и уже настроенные соотношения (например «при пустой руке
 * добор важнее удара») не сдвигаются. Премия ограничена половиной веса, чтобы оценка карты не
 * перевешивала решение «бить или добрать».
 *
 * `weakness` — здоровье самого слабого врага, до которого бот сейчас достаёт (0 — неизвестно). Карта,
 * которой хватает на убийство, получает премию «добить», а сила сверх нужной считается переплатой:
 * добивать помощника с 2 hp пятёркой незачем, сильная карта подождёт более крупной цели.
 *
 * `strength` — **эффективное** число карты из её же правил (`bot/play/cards.js: cardPromise`): «Погребальный
 * звон» — 6, пока Анубис не двигался. `promise` — прочая обещанная польза (сброс чужой карты, добор).
 * За обе платит ген `condition`: у эталонов он нулевой, поэтому они играют по напечатанному числу.
 *
 * **Оценка размена** (гены `tradeCost`, `tradeRisk`, `tradeWound`, `tradeFuel`/`tradeFuelSlope`,
 * политика `trade`, §37):
 * - `tradeCost` — карта в бою стоит не только своего числа: её усиление (`bonus`) сгорает вместе с ней,
 *   и карта 4/3 уносит из колоды 4 урона и 3 топлива. Отсюда `cost = (value + bonus) / value`;
 * - `tradeRisk` — ответный удар: если боец может не пережить чужую атаку (её ожидание даёт
 *   `expectedAttack`), размен плохой, если только он не добивающий. Это то же, что защита считает для
 *   себя (`threat`), только со стороны атакующего;
 * - `tradeWound` — **цена ранения в общей шкале**: бой меняет материал (моё здоровье против чужого,
 *   `material: { mine, theirs }`), и если перевес после размена ухудшается, атака дешевеет;
 * - `tradeCards` — **размен по картам**: `rivalHand` (чужие карты в руке — открытая величина) решает,
 *   ответят ли на удар картой. Пустая рука поднимает цену атаки, полная опускает: свои карты лучше не
 *   тратить, пока ответ у соперника есть;
 * - `tradeRivalFuel` — **колода соперника в цене боя**: обмен карты на карту в бою (моя в сброс, его
 *   защита в сброс) приближает к истощению того, у кого колода тоньше. Чем меньше его колода, тем дороже
 *   атака; своя тонкая колода, наоборот, просит поберечь карту (это тот же `rivalFuel`, что у темпа, но
 *   в цене одного боя);
 * - `tradeFuel`/`tradeFuelSlope` — исход колоды: у порога `tradeFuel` бездействие резко дорожает, а
 *   `tradeFuelSlope` добавляет плавный рост цены атаки по мере опустошения колоды (0 — только порог);
 * - `tempo`/`tempoRound` — **темп затянувшегося хода**: к `tempoRound`-му ходу атака получает добавку
 *   `tempo` (то есть ×(1 + `tempo`)), потому что откладывать бой при двух тонких колодах уже нечего.
 *   Это единственный ген, который смотрит на **номер хода**, а не на запас колоды.
 * - `initiative` — **взаимная летальность** (§43): если моя карта добивает врага, а его ожидаемый ответ
 *   добивает моего бойца, откладывать удар нельзя — ударит тот, чей сейчас ход. Такой удар получает
 *   множитель `1 + initiative` (страховка `tradeRisk` при этом не применяется: `kills` её и так снимает);
 * - `lastAction` — **последнее действие хода** (§43): когда действий осталось одно, добор и маневр уже
 *   ничего не успевают, и карта получает множитель `1 + lastAction`. Так бот перестаёт «копить на потом»
 *   внутри хода, где копить нечего;
 * - `actionSecond` — **после своего удара** (§43): сыгранная в этом ходу карта делает сближение дешевле
 *   (`stepCloser` × (1 − `actionSecond`)), иначе бот после удара идёт догонять вместо размена;
 * - `deal` — **затянувшийся безбойный ход** (§43): если к `dealRound`-му ходу боя не было, атака получает
 *   `1 + deal` — в паре контролей партия иначе идёт к истощению обоих (разобрано в §42);
 * - `focus`/`focusLow` — **добивание**: удар по врагу с остатком здоровья ≤ `focusLow` получает надбавку
 *   `focus · (1 − hp / focusLow)`, то есть убрать бойца с поля важнее, чем снять 3 hp с полного.
 */
export const attackWeight = (
  card,
  weights,
  {
    weakness = 0,
    average = 0,
    strength = null,
    promise = 0,
    hp = 0,
    threat = 0,
    fuel = 0,
    rivalFuel = null,
    material = null,
    rivalHand = null,
    round = 0,
    actionsLeft = null,
    inFight = true,
    enemyHp = 0,
    enemyType = null,
    enemyImportant = 0,
    stock = null,
    rivalCards = 0,
    attackerType = null,
    attackerImportant = 0,
    cancelRisk = 0,
    deferred = 0,
    healPower = 0,
  } = {},
) => {
  const attack = Number(weights?.attack) || 0;
  const worth = Number(weights?.cardValue) || 0;
  const pays = Number(weights?.condition) || 0;
  const printed = Math.max(0, Number(card?.value) || 0);
  const effective =
    pays > 0 && strength != null ? Math.max(printed, Number(strength) || 0) : printed;
  const premium = pays * (Number(promise) || 0) * cancelFactor(weights, cancelRisk);
  // цена «объявил раньше окна»: обещание, которое карта получила бы на своём номере действия, теряется
  // вместе с картой (`deferred` считает `bot/play/cards.js: cardPromise`)
  const deferGene = gene('defer', Number(weights?.defer) || 0);
  const deferredLoss = deferGene > 0 ? deferGene * Math.max(0, Number(deferred) || 0) : 0;
  // последний щит: гибрид в атаку дешевеет, когда защит в руке и колоде почти не осталось (ген `stock`)
  const stockGain = stockFactor(weights, {
    stock,
    hybrid: String(card?.type) === 'hybrid',
    rivalCards,
  });
  // порог перевеса по здоровью: при явном перевесе партию упрощают — давим, а не берегём карту
  const leadGain = leadFactor(weights, material ?? {});
  // чужая рука пуста: удар вернее — карты на ответ у соперника нет (ген `handPunch`, Анубис и Снежная)
  const handPunch = Number(weights?.handPunch) || 0;
  const punchGain =
    handPunch > 0 && Number.isFinite(Number(rivalHand)) && Number(rivalHand) <= 1
      ? 1 + handPunch * 0.25
      : 1;
  if (worth <= 0 || average <= 0)
    return Math.max(0, (attack + premium) * stockGain * leadGain * punchGain - deferredLoss);

  const kills = weakness > 0 && effective >= weakness;
  const useful = kills ? Math.min(effective, weakness) : effective;
  const scale = Math.max(-0.5, Math.min(0.5, (worth * (useful - average)) / average));
  const waste = kills ? Math.max(0, effective - weakness) : 0;

  // цена карты: усиление уходит вместе с ней, поэтому сильная карта дороже
  const bonus = Math.max(0, Number(card?.bonus) || 0);
  const cost =
    printed > 0
      ? 1 + (Number(weights?.tradeCost) || 0) * (bonus / printed)
      : 1 + (Number(weights?.tradeCost) || 0);

  // ответный удар: своё здоровье против ожидания чужой атаки (добивание от риска свободно)
  const riskGene = Number(weights?.tradeRisk) || 0;
  const risk =
    riskGene > 0 && Number(threat) > 0 && Number(hp) > 0 && !kills
      ? Math.max(
          0,
          1 - (riskGene * Math.max(0, Number(threat) - Number(hp))) / Math.max(1, Number(threat)),
        )
      : 1;

  // приманка: слабый удар дешёвого помощника по полной чужой руке — ответ всё равно потратят на него,
  // поэтому часть `tradeRisk` прощаем (ген `bait`)
  const bait = baitFactor(weights, { attackerType, attackerImportant, card, rivalCards });
  const riskNow = bait > 0 ? risk + (1 - risk) * bait : risk;

  // цена ранения в общей шкале: **отставание по материалу** (моё здоровье против чужого) поднимает
  // цену атаки — отставать нельзя, а перевес разрешает поберечь карту. Считается по открытым числам:
  // своё здоровье, здоровье чужих бойцов (помощник весит половину) и ожидание их атаки.
  const woundGene = Number(weights?.tradeWound) || 0;
  const mineHp = Number(material?.mine) || 0;
  const theirsHp = Number(material?.theirs) || 0;
  const total = mineHp + theirsHp;
  const advantage = total > 0 ? (mineHp - theirsHp) / total : 0;
  const wound = woundGene > 0 ? 1 + woundGene * Math.max(-1, Math.min(1, -advantage)) : 1;

  // исход колоды: порог «добор дороже атаки» плюс плавный рост цены атаки по мере опустошения колоды
  const fuelGene = Number(weights?.tradeFuel) || 0;
  const fuelSlope = Number(weights?.tradeFuelSlope) || 0;
  const fuelGain =
    (fuelGene > 0 && Number(fuel) <= fuelGene ? 1.5 : 1) +
    (fuelSlope > 0 ? fuelSlope / Math.max(1, Number(fuel) || 1) : 0);

  // размен по картам: чем меньше у соперника карт в руке, тем вернее удар не встретят картой, поэтому
  // цена атаки растёт; полная рука, наоборот, просит поберечь свою карту (пустая рука — множитель 1,5)
  const cardsGene = Number(weights?.tradeCards) || 0;
  const hand = Number(rivalHand);
  const cardsGain =
    cardsGene > 0 && Number.isFinite(hand)
      ? 1 + cardsGene * 0.5 * (1 - Math.max(0, Math.min(1, hand / 5)))
      : 1;

  // колода соперника в цене боя: обмен карты на карту приближает к истощению того, чья колода тоньше,
  // поэтому тонкая чужая колода поднимает цену атаки, а тонкая своя — опускает
  const rivalFuelGene = Number(weights?.tradeRivalFuel) || 0;
  const rival = Number(rivalFuel);
  // моя колода минус чужая: впереди по запасу — тонкая чужая колода, значит истощение ближе у него
  const fuelLean = Math.max(0, Number(fuel) || 0) - Math.max(0, rival);
  const deckGain =
    rivalFuelGene > 0 && Number.isFinite(rival)
      ? 1 + rivalFuelGene * 0.4 * Math.max(-1, Math.min(1, fuelLean / 8))
      : 1;

  // Темп затянувшегося хода (§43): цена откладывания. Колоды кончаются у обоих, и в этой фазе «поберечь
  // карту» уже не работает — тянуть означает ждать истощения, которое бьёт по обоим одинаково, а тот, кто
  // ударит первым, заберёт инициативу. Сигнал — номер хода, которого у других генов не было (у `tradeFuel`
  // и `tradeRivalFuel` считается только запас колоды).
  const tempoGene = gene('tempo', Number(weights?.tempo) || 0);
  const tempoRound = Math.max(1, gene('temporound', Number(weights?.tempoRound) || 20));
  const tempoGain =
    tempoGene > 0 ? 1 + tempoGene * Math.min(1, Math.max(0, Number(round) || 0) / tempoRound) : 1;

  // взаимная летальность: добиваю его — и он добивает меня ответом. Первым бьёт тот, чей ход, поэтому
  // цена откладывания бесконечна, а цена удара — нет
  const initiativeGene = gene('initiative', Number(weights?.initiative) || 0);
  const lethalTrade =
    initiativeGene > 0 &&
    kills &&
    Number(threat) > 0 &&
    Number(hp) > 0 &&
    Number(threat) >= Number(hp)
      ? 1 + initiativeGene
      : 1;

  // последнее действие хода: добор и маневр уже не успевают ничего, поэтому карта весит больше
  const lastGene = gene('lastaction', Number(weights?.lastAction) || 0);
  const lastGain =
    lastGene > 0 && Number.isFinite(Number(actionsLeft)) && Number(actionsLeft) <= 1
      ? 1 + lastGene
      : 1;

  // затянувшийся безбойный ход: боя ещё не было, а ход уже поздний — в паре контролей это дорога
  // к истощению обоих, поэтому атака дешевеет (разобрано в §42)
  const dealGene = gene('deal', Number(weights?.deal) || 0);
  const dealRound = Math.max(1, gene('dealround', Number(weights?.dealRound) || 15));
  const dealGain =
    dealGene > 0 && inFight === false && (Number(round) || 0) >= dealRound ? 1 + dealGene : 1;

  // добивание раненого: убрать бойца с поля важнее, чем снять те же 3 hp с полного
  const focusGene = gene('focus', Number(weights?.focus) || 0);
  const focusLow = Math.max(1, gene('focuslow', Number(weights?.focusLow) || 5));
  const focusGain =
    focusGene > 0 && Number(enemyHp) > 0 && Number(enemyHp) <= focusLow
      ? 1 + focusGene * (1 - Number(enemyHp) / focusLow)
      : 1;

  // За что платит добивание: убрать героя — победа; важного помощника (Амат держит пелену, ворона носит
  // «Клёв в темноте») — половина цены; обычное тело — мелочь. Потолок важности 0,55, а не 0,85: помощник
  // не должен весить как герой — иначе бот тратит карту 7 в тело с 2 hp, когда рядом стоит герой
  // (замер §75, партия владельца).
  const finishGene = Number(weights?.finish) || 0;
  const finishBody = Math.max(0, Math.min(1, gene('finishbody', Number(weights?.finishBody) || 0)));
  const bodyWorth =
    enemyType == null || String(enemyType) === 'hero'
      ? 1
      : 0.15 + 0.55 * Math.min(1, Math.max(0, Number(enemyImportant) || 0));
  const finishGain = kills ? finishGene * (1 - finishBody * (1 - bodyWorth)) : 0;

  // перерасход по телу: урон вдвое больше его здоровья — выброшенная карта, а не умное добивание
  const overkillGene = Math.max(1, gene('overkill', Number(weights?.overkill) || 0) || 1);
  const wasteWeight = enemyType == null || String(enemyType) === 'hero' ? 1 : overkillGene;

  const weight = Math.max(
    0,
    (attack *
      (1 + scale) *
      fuelGain *
      cardsGain *
      deckGain *
      riskNow *
      wound *
      tempoGain *
      lethalTrade *
      lastGain *
      dealGain *
      focusGain *
      stockGain *
      leadGain *
      punchGain -
      (attack * worth * waste * wasteWeight) / Math.max(1, average) / 2) /
      Math.max(1, cost) +
      finishGain +
      premium -
      deferredLoss,
  );
  // чип-урон против лечения: удар не сильнее их лечения за ход — карта уходит почти впустую
  const strike = Math.max(0, Number(strength ?? printed) || 0);
  if (healPower > 0 && strike > 0 && strike <= healPower) return weight * CHIP_ATTACK;
  return weight;
};

/**
 * Вес карты защиты: закрыть ровно столько, сколько нужно, и не переплачивать. `threat` — число
 * объявленной карты атаки (0 — неизвестно). Переплата силой карты не даёт ничего: урон считается как
 * `max(0, атака − защита)`, поэтому лишние очки защиты сгорают вместе с картой.
 *
 * `strength` — эффективное число карты из её правил: у «Санава» значение равно усилению чужой атаки,
 * и в открытом бою это уже известно (`cardPromise` с `open: true`). Платит за него ген `condition`.
 */
export const defenseWeight = (
  card,
  weights,
  { threat = 0, strength = null, save = null, cancels = false, promiseWorth = 0 } = {},
) => {
  const defend = Number(weights?.defend) || 0;
  const worth = Number(weights?.cardValue) || 0;
  const printed = Math.max(0, Number(card?.value) || 0);
  const effective =
    (Number(weights?.condition) || 0) > 0 && strength != null
      ? Math.max(printed, Number(strength) || 0)
      : printed;
  const keep =
    saveFactor(weights, save, threat) *
    cancelKeepFactor(weights, { cancels, save, threat, effective });
  // послебоевые эффекты защиты (M5b): «Мстительный джинн» платит уроном атакующему, и без этой
  // добавки карта с эффектом весила ровно столько же, сколько равная ей без него
  const extra = Math.max(0, Number(promiseWorth) || 0) * (Number(weights?.effect) || 0);
  if (worth <= 0) return (defend + extra) * keep;

  if (threat <= 0) return (defend + extra + worth * effective) * keep;

  return (
    Math.max(
      0,
      defend +
        extra +
        worth * Math.min(effective, threat) -
        worth * Math.max(0, effective - threat),
    ) * keep
  );
};

/**
 * Стоит ли вообще спасать того, по кому бьют. Карта защиты — это тоже карта, и тратить её на тело с
 * 2 hp обычно глупо: помощник вернётся картой возврата, а защита ушла. Исключение — **важный** помощник
 * (`bot/play/pool.js: assistantImportance`): у Анубиса от Амат зависит активность пелены, у Снежной
 * королевы ворона — атака «Клёв в темноте», поэтому за них держатся. Приговорённое тело (урон уже не
 * меньше здоровья) не спасают вовсе: карта уйдёт впустую.
 */
const saveFactor = (weights, save, threat) => {
  const body = gene('defendbody', Number(weights?.defendBody) || 0);
  if (body <= 0 || save == null || save.type !== 'assistant') return 1;
  // ценность тела из набора (M6): важный боец защищается тем охотнее, чем дороже его потеря
  const value = Math.max(0.2, Number(save.value) || 1);
  if (save.important === true) return 1 + body * value;

  const doomed = Number(threat) > 0 && Number(threat) >= (Number(save.hp) || 0);
  return Math.max(0.05, 1 - body * value * (doomed ? 1 : 0.7));
};

/**
 * Вес варианта свойства (`optionWorth` из `bot/play/cards.js`: польза и цена в единицах «примерно карта»).
 * `option: 0` — политика варианты не оценивает, все равны (нужно фаззингу: иначе редкие ступени
 * перестают проверяться).
 */
export const optionWeight = (worth, weights) => {
  const option = Number(weights?.option) || 0;
  if (option <= 0) return 1;

  const gain =
    (Number(worth?.value) || 0) - (Number(weights?.optionCost) || 0) * (Number(worth?.cost) || 0);
  return Math.max(0, option * (1 + gain));
};

/**
 * Вес цели: добить раненого (`finish`), ударить героя (`heroTarget`), прочий боец (`target`).
 * Здоровье и тип чужого бойца открыты любому клиенту — это не чтение чужой руки, а то же, что видит
 * игрок на доске. Свой боец (выбор атакующего) сюда не попадает: за него отвечает `pick`.
 */
/** Важность чужого помощника (0..1, `assistantImportance`): снять Амат или ворону дороже, чем тело. */
const TARGET_IMPORTANT = 0.5;

/** Доля веса атаки, чей удар не сильнее лечения соперника за ход: чип-урон почти не считается. */
const CHIP_ATTACK = 0.35;

export const targetWeight = (fighter, weights, { importance = 0 } = {}) => {
  if (!fighter) return Number(weights?.pick) || 1;
  const hp = Number(fighter.currentHp) || 0;
  const bonus = 1 + Math.max(0, Number(importance) || 0) * TARGET_IMPORTANT;
  if (hp <= 3) return (Number(weights?.finish) || 1) * bonus;
  if (fighter.type === 'hero') return Number(weights?.heroTarget) || 1;
  return (Number(weights?.target) || 1) * bonus;
};

/**
 * Вес шага в окне перемещения. Виды: `step` — выйти на дистанцию удара, `closer` — подойти ближе,
 * `away` — выйти из-под удара (враг ближе своей дальности, а мы достаём дальше), `idle` — топтание.
 * Шаг на **свою** стихию получает премию `terrain`: паспорт героя подсказывает, где ему выгодно стоять.
 * У эталонов `terrain: 0`, но шаг «в никуда» с нулевым весом всё равно не предлагается — иначе бот
 * топчется и партия не заканчивается.
 *
 * Сверх этого три признака поля (`.docs/bot-strategies.md` пп. 1, 2 «б», 8):
 * - `noAttack` — **опасная дистанция**: с клетки не достаём никого, а враг оттуда достаёт. Такой шаг
 *   оплачивает чужой ход, поэтому множитель `contactFactor` его снимает;
 * - `foeTerrain` — клетка чужой стихии: встать туда, где срабатывают карты соперника, — контроль поля;
 * - `foeRoute`/`foeRoom` — перекрыть кратчайший путь чужого героя к моим дешёвым бойцам и закрыть ему
 *   выход: это те же единицы, что у `guard` (перекрытие пути к своему герою), только с той стороны.
 * - `flee` — отход в тыл: приговорённый важный помощник (Амат, ворона) уходит, пока держит механику пака.
 */
export const movementWeight = (
  weights,
  {
    kind = 'idle',
    affinity = false,
    guard = 0,
    exposed = 0,
    cluster = 0,
    noAttack = false,
    foeTerrain = false,
    foeRoute = 0,
    foeRoom = 0,
    flee = 0,
    // сколько врагов в области моих карт (M7c): стоять там, где мои карты бьют по площади, выгоднее
    area = 0,
  } = {},
) => {
  // топтание на месте стоит 0 и в предложении не участвует, но встать на **свою** стихию — не топтание:
  // у паков на ней играют карты («Мстительный джинн» на лаве), поэтому такая клетка стоит столько же,
  // сколько удержание своей (`hold`). Иначе шаг на лаву рядом с врагом не попадал в перечень вовсе
  const base =
    kind === 'step'
      ? weights?.step
      : kind === 'closer'
        ? weights?.stepCloser
        : kind === 'away'
          ? weights?.stepAway
          : affinity
            ? Math.max(Number(weights?.stepIdle) || 0, Number(weights?.hold) || 0)
            : weights?.stepIdle;
  const bonus = affinity ? Number(weights?.terrain) || 0 : 0;
  // тело в проходе: клетка, после которой врагу до героя дольше, стоит премии `guard`; клетка под
  // тремя стволами — штрафа `exposed`. Премия не перевешивает сам шаг: позиция важна, но не вместо хода.
  // Потолок у топтания — `guardFloor`: перекрыть проход можно и стоя в стороне (шаг «в никуда» весит 0
  // и не предлагается), иначе помощник-блокер физически не мог встать в коридор
  const cap = Math.max(Number(base) || 0, gene('guardfloor', Number(weights?.guardFloor) || 0));
  const cover = Math.min(
    cap,
    gene('guard', Number(weights?.guard) || 0) * Math.max(0, Number(guard) || 0),
  );
  const risk = gene('exposed', Number(weights?.exposed) || 0) * Math.max(0, Number(exposed) || 0);
  const contact = noAttack ? contactFactor(weights) : 1;
  const ground = foeTerrain
    ? gene('foeterrain', Number(weights?.foeterrain) || 0) * FOE_TERRAIN
    : 0;
  const route = gene('foeguard', Number(weights?.foeguard) || 0) * FOE_ROUTE * share01(foeRoute);
  const room = gene('foeroom', Number(weights?.foeroom) || 0) * FOE_ROOM * share01(foeRoom);
  const rear = gene('flee', Number(weights?.flee) || 0) * FLEE_STEP * share01(flee);
  // пачка: область соперника снимает всех своих в радиусе сразу («Кристальный резонанс», «Сжечь всех
  // дотла»), поэтому стоять вплотную к своим — риск. Включается профилем героя (`spread`): у остальных
  // паков такой механики соперника в разборе не было
  const crowd = spreadWeight(weights) * CROWD_STEP * Math.max(0, Number(cluster) || 0);
  // зона контроля: клетка в области, где мои карты бьют по нескольким врагам сразу
  const zone =
    Math.max(0, Number(weights?.areaControl) || 0) *
    AREA_CONTROL_STEP *
    Math.max(0, Number(area) || 0);

  return Math.max(
    0,
    ((Number(base) || 0) + bonus + cover - risk) * contact +
      ground +
      route +
      room +
      rear +
      zone -
      crowd,
  );
};

/** Премия за каждого врага в области моих карт (`areaControl`, M7c). */
export const AREA_CONTROL_STEP = 0.8;

/** Сила штрафа за пачку: во сколько единиц веса обходится **каждый** свой боец вплотную к клетке. */
export const CROWD_STEP = 2.5;

/** Профиль героя включает штраф за пачку (`spread`); у остальных он нулевой. */
const spreadWeight = weights => Math.max(0, Number(weights?.spread) || 0);

/**
 * Вес клетки для **телепорта** — постановки без прохода («Немой приговор», перенос Анубиса на песок,
 * «Путь на закате»). Телепорт от шага отличается не ценой пути, а его отсутствием: маршрут не тратится,
 * поэтому клетка оценивается **сама по себе** — вышел ли из-под удара, достаёшь ли оттуда, срезало ли
 * путь. Шаг и телепорт считаются разными функциями, иначе перенос получал цену топтания (`stepIdle: 0`)
 * и окно закрывалось первым попавшимся вариантом. `shortcut` — сколько шагов перенос срезал.
 */
export const TELEPORT_SHORTCUT = 1.2;
/** «Ничего не изменилось» в шкале телепорта: клетка равна отказу от переноса (`pick`). */
export const TELEPORT_BASE = 1;
/** Дотянуться до цели оттуда, куда перенос ставит, — главная причина телепорта (Дороти к дальнику). */
export const TELEPORT_REACH = 3;
export const TELEPORT_CLOSER = 1.2;
export const TELEPORT_ESCAPE = 1.6;
export const TELEPORT_HOLD = 0.5;
export const TELEPORT_RISK = 2;

export const teleportWeight = (
  weights,
  { kind = 'idle', affinity = false, guard = 0, exposed = 0, shortcut = 0, setup = 0 } = {},
) => {
  // Своя база, а не `movementWeight`: у шага «топтание» и «уход» весят 0 (иначе бот топчется), а у
  // переноса 0 значил бы «отказ выгоднее любого выхода из-под удара» — окно закрывалось бы первым
  // попавшимся вариантом. Здесь 1 — «позиция не изменилась», всё, что лучше, добавляет, что хуже, снимает
  const reach =
    kind === 'step'
      ? TELEPORT_REACH
      : kind === 'closer'
        ? TELEPORT_CLOSER
        : kind === 'away'
          ? TELEPORT_ESCAPE
          : 0;
  const terrain = affinity ? Math.max(0, Number(weights?.terrain) || 0) * 0.2 : 0;
  const cover =
    gene('guard', Number(weights?.guard) || 0) * TELEPORT_HOLD * Math.max(0, Number(guard) || 0);
  const risk =
    gene('exposed', Number(weights?.exposed) || 0) *
    TELEPORT_RISK *
    Math.max(0, Number(exposed) || 0);
  const cut =
    gene('teleport', Number(weights?.teleport) ?? 1) *
    Math.max(0, Number(shortcut) || 0) *
    TELEPORT_SHORTCUT;
  // подготовка под карту из руки (M7): клетка, делающая позиционное условие выполнимым
  const prep = Math.max(0, Number(setup) || 0);

  return Math.max(0, TELEPORT_BASE + reach + terrain + cover - risk + cut + prep);
};

/**
 * Вес обмена бойцов местами (`SWAP_FIGHTERS` — умение Дороти и «Тото отвлекает»). Обмен бесплатен и не
 * трогает бюджет движения, поэтому его цена — прирост позиции **двух** бойцов: `delta` считается той же
 * шкалой, что и вес шага (`movementWeight`), и приходит от `bot/play/decide.js: swapDelta`.
 */
export const swapWeight = (weights, { delta = 0 } = {}) => {
  const base = Number(weights?.pick) || 0;
  const gain = gene('swap', Number(weights?.swap) ?? 1) * Number(delta);

  return Math.max(0.01, base + gain);
};

/** Во сколько единиц веса обходится шаг «плохой» клетки при чужом переносе (`banishWeight: value`). */
export const BANISH_STEP = 1.5;

/**
 * Вес клетки для **чужого** переноса: врага выгодно выселить под свои удары и подальше от своих
 * (`banishWeight`), а не жребием, как было (`weights.pick` на все клетки).
 */
export const banishWeight = (weights, { value = 0 } = {}) => {
  const base = Number(weights?.pick) || 0;
  const gain = gene('banish', Number(weights?.banish) ?? 1);

  return Math.max(0.01, base + gain * BANISH_STEP * Number(value));
};

/**
 * Вес «закончить перемещение». `good` — позиция уже выгодная (в своей дистанции, а враг оттуда не
 * достаёт), `affinity` — стоим на своей стихии: за такое место держатся, поэтому добавляется `hold`.
 */
export const holdWeight = (
  weights,
  { useful = false, good = false, affinity = false, cluster = 0, guard = 0, foeRoute = 0 } = {},
) => {
  const base = useful ? weights?.movePass : weights?.movePassIdle;
  const bonus = good || affinity ? Number(weights?.hold) || 0 : 0;
  const crowd = spreadWeight(weights) * CROWD_STEP * Math.max(0, Number(cluster) || 0);
  // «закончить перемещение» в проходе — не бездействие: тело, которое уже стоит на чужом маршруте,
  // держит стену. Без этой премии шаг (база `step`) всегда перевешивал, и дух/гарпия уходили из коридора.
  const cover =
    (Number(weights?.guard) || 0) * Math.max(0, Number(guard) || 0) +
    (Number(weights?.foeguard) || 0) * Math.max(0, Number(foeRoute) || 0);

  return Math.max(0, (Number(base) || 0) + bonus + cover - crowd);
};

/**
 * Вес **своего** бойца, когда выбирают, кто будет бить. Раньше все свои были равны (`pick` = 1), то есть
 * бот одинаково охотно посылал в бой полного героя и помощника с одним здоровьем — решал только
 * роллаут. Здесь два правила, оба про размен:
 *
 * - **здоровье**: ответный урон достаётся тому, кто ударил, поэтому полный боец охотнее;
 * - **важность** (`bot/play/pool.js: assistantImportance`): важного помощника (Амат, ворона) в размен не
 *   посылают — на нём держится механика пака.
 *
 * Усиление ограничено: это перевес между своими, а не замена решения «бить или нет». Ноль гена
 * (`BOT_GENE_ATTACKERS=0`) возвращает прежнее равенство — так правка меряется.
 */
export const ATTACKER_HEALTH = 0.4;
export const ATTACKER_IMPORTANT = 0.5;

export const attackerWeight = (weights, fighter, { importance = 0 } = {}) => {
  const base = Number(weights?.pick) || 0;
  const power = gene('attackers', 1);
  if (!(power > 0) || fighter == null) return base;

  const hp = Math.max(0, Number(fighter.currentHp) || 0);
  const max = Math.max(hp, Number(fighter.startHp) || hp) || 1;
  const health = hp / max;
  // важность считается только у помощников: у героя она и так единица по смыслу
  const keyed =
    String(fighter.type) === 'hero' ? 0 : Math.max(0, Math.min(1, Number(importance) || 0));

  return base * (1 + ATTACKER_HEALTH * power * health) * (1 - ATTACKER_IMPORTANT * power * keyed);
};

/** До какого запаса колоды добор считается рискованным: пустая колода — это 2 урона за карту. */
export const FATIGUE_MARGIN = 6;

/**
 * Вес добора. Колода **не перетасовывается** (`shared/actions/cards.js`), сброс топливом не считается,
 * поэтому каждый добор приближает истощение: при запасе меньше `FATIGUE_MARGIN` добор дешевеет
 * (`fatigue` — насколько сильно). Исключение — почти пустая рука: без карт боец не бьёт и не защищается,
 * поэтому там добор нужен любой ценой, и вес `draw` остаётся как задан политикой.
 *
 * **Сушка руки** (`choke`): добор при полной руке — это карта из колоды сразу в сброс, потому что в конце
 * хода рука сбрасывается до лимита. Такая карта сожжена, а не сыграна, поэтому вес добора падает на долю,
 * которая не влезет. Ноль гена — прежнее поведение.
 */
export const drawWeight = (
  weights,
  { fuel = FATIGUE_MARGIN, hand = 3, handLimit = 7, handTarget = null, amount = 1 } = {},
) => {
  const draw = Number(weights?.draw) || 0;
  const fatigue = Number(weights?.fatigue) || 0;
  const choke = chokeFactor(weights, { hand, handLimit, handTarget, amount });
  if (fatigue <= 0 || hand <= 1 || fuel >= FATIGUE_MARGIN) return draw * choke;

  return draw * Math.max(0, fuel / FATIGUE_MARGIN) ** fatigue * choke;
};

/**
 * Множитель «рука и так полная»: сколько добра теряется в конце хода, столько и снимается с веса.
 * `hand` и `handLimit` — свои; лимит берётся у игрока, а не из правил, потому что умение его понижает.
 *
 * Не ноль: маневр — это ещё и **перемещение**, а не только добор, и запирать бойца «на месте, пока рука
 * полная» нельзя — бывает, что уйти дороже, чем сжечь карту. Но и не треть: при полной руке добор —
 * это карта из колоды сразу в сброс, и такой перебор бот не должен предпочитать делу (замечание
 * владельца: три действия на «перемещение на месте», потом сброс двух карт, а рядом были цели для
 * атаки). Остаток 0,05 оставляет объявление перемещения **возможным**, когда другого выхода нет, но
 * ниже паса и любого полезного действия.
 */
const CHOKE_FLOOR = 0.05;

const chokeFactor = (weights, { hand = 3, handLimit = 7, handTarget = null, amount = 1 } = {}) => {
  const choke = Number(weights?.choke) || 0;
  if (choke <= 0 || amount <= 0) return 1;
  // цель по руке: против соперника, который наказывает широкую руку, держим ниже лимита
  const limit = Number(handTarget) > 0 ? Number(handTarget) : Number(handLimit);
  const room = Math.max(0, limit - Number(hand));

  return Math.max(CHOKE_FLOOR, 1 - choke * Math.max(0, 1 - room / amount));
};

/** Запас колоды, с которого израсходованная карта начинает чего-то стоить: топливо кончается раньше нуля. */
export const KEEP_FUEL = 10;

/**
 * Цена одной израсходованной карты в общей шкале веса. Считается по делу: карта ушла из руки — рука
 * доберётся до лимита, а пустая колода это **2 урона за карту** истощения. Одна карта в бою весит
 * несколько единиц, поэтому и цена карты мерится не десятыми.
 */
export const KEEP_CARD = 4;

/**
 * Цена карты **как запаса** (запрос владельца, m02166). Разыгранная карта уходит в сброс, а рука всё равно
 * доберётся до лимита, поэтому каждая трата приближает конец колоды — а пустая колода это истощение, 2 урона
 * за карту. Ошибка прежних версий — оценивать только пользу эффекта: карта стоит ещё и как топливо будущих
 * боёв, и когда колода тонкая или соперник по колоде впереди, слабую пользу гасим. Возвращает **вычитаемое**
 * из веса, поэтому решает не «играть или нет», а «стоит ли эта польза такой карты».
 *
 * Ноль у гена — прежнее поведение: `$env:BOT_GENE_KEEP='0'`.
 */
export const keepPrice = (weights, { fuel = KEEP_FUEL, rivalFuel = null } = {}) => {
  const keep = Number(weights?.keep) || 0;
  if (keep <= 0) return 0;
  const mine = Number(fuel) || 0;
  const deficit = Math.max(0, KEEP_FUEL - mine) / KEEP_FUEL;
  // соперник по колоде впереди — его часы идут медленнее: тянуть нам нельзя, но и сбрасывать нечего
  const behind =
    rivalFuel == null ? 0 : Math.max(0, (Number(rivalFuel) || 0) - mine) / (2 * KEEP_FUEL);

  return keep * KEEP_CARD * (deficit + behind);
};

/**
 * Запас защит (рука + колода), ниже которого гибрид в атаку — это трата последнего щита (`defenseStock`).
 * Три, а не два: играя гибридом в атаку, герой отдаёт щит и остаётся с парой — «придерживать пару защит»
 * это и значит. `BOT_GENE_STOCK=0` отключает правило целиком, поэтому число меряется без правок кода.
 */
export const KEEP_DEFENSE = 3;

/** Насколько гибрид в атаку дешевеет при пустом запасе защит и полной чужой руке; пол — `STOCK_FLOOR`. */
const STOCK_ATTACK = 0.5;
const STOCK_FLOOR = 0.25;
/** Премия за избыток защит: гибрид в атаку при запасе выше цели (`reserveHigh`). */
const RESERVE_HIGH_STEP = 0.15;

/** Насколько своя механика карты (отмена, добор, лечение) поднимает её цену в окне «карту тратят». */
const STOCK_OWN = 0.5;

/**
 * Порог «важного» помощника: на нём держится механика пака (Амат, ворона, Тото) — таким в размен не
 * ходят, и приманкой он быть не может. Тот же порог читает `decide.js` (`assistantImportance`).
 */
export const BODY_KEY = 0.5;

/** Перевес по материалу (в hp), за которым цена атаки меняется сразу, а не плавно. */
const LEAD_HP = 5;
/** Насколько дороже атака при перевесе (`×1,28`) и дешевле при таком же отставании (`×0,85`). */
const LEAD_ATTACK = 0.28;
const LEAD_BEHIND = 0.15;

/**
 * **Порог перевеса по здоровью** (`.docs/bot-strategies.md` п. 9). `wound` считает перевес плавно, а на
 * 4 hp разницы даёт всего ~10% скидки — при явном перевесе партию надо упрощать, а не отсиживаться.
 * Поэтому за порогом `LEAD_HP` цена атаки падает сразу на `LEAD_ATTACK`, а при таком же отставании —
 * растёт на `LEAD_BEHIND`. Материал приходит симметричным: герой 1, помощник 0.5 (`decide.js`).
 *
 * `BOT_GENE_LEAD=0` возвращает прежнее поведение — так правка меряется.
 */
export const leadFactor = (weights, { mine = 0, theirs = 0 } = {}) => {
  const power = gene('lead', 1);
  if (!(power > 0)) return 1;
  const lead = (Number(mine) || 0) - (Number(theirs) || 0);
  if (lead >= LEAD_HP) return 1 + LEAD_ATTACK * power;
  if (lead <= -LEAD_HP) return Math.max(0.5, 1 - LEAD_BEHIND * power);

  return 1;
};

/** Карта, которой бьют **приманкой**: не убить, а выбить защиту из чужой руки. */
const BAIT_CARD = 2;

/** Насколько приманка снимает риск ответного удара: ответ по дешёвому телу — не потеря героя. */
const BAIT_RISK = 0.6;

/**
 * **Приманка помощником** (`.docs/bot-strategies.md` п. 2). Помощник бьёт **слабой** картой, чтобы
 * соперник потратил ответ, — и удар героя потом встречает уже пустая рука. Риск ответного удара для
 * такого удара считается иначе: тело дешёвое, а рука соперника полна, значит ответ всё равно потратят на
 * него. Возвращает долю, на которую нужно «простить» `tradeRisk` (0 — приманки нет).
 *
 * Условия: бьёт помощник, он не важный (`BODY_KEY`), карта не сильнее `BAIT_CARD`, у соперника 4+ карт.
 * `BOT_GENE_BAIT=0` возвращает прежнее поведение — так правка меряется.
 */
export const baitFactor = (
  weights,
  { attackerType = null, attackerImportant = 0, card = null, rivalCards = 0 } = {},
) => {
  const power = gene('bait', 1);
  if (!(power > 0)) return 0;
  if (String(attackerType) !== 'assistant') return 0;
  if ((Number(attackerImportant) || 0) >= BODY_KEY) return 0;
  if (Math.max(0, Number(card?.value) || 0) > BAIT_CARD) return 0;
  if ((Number(rivalCards) || 0) < 4) return 0;

  return Math.min(1, power) * BAIT_RISK;
};

/**
 * **Запас защит** (`defenseStock`, `.docs/bot-strategies.md` п. 3). Гибрид — это и удар, и защита: бить
 * им, когда в руке и колоде осталась одна защитная карта или ни одной, значит отдать последний щит
 * в обмен, на который ответят картой. Множитель к весу атаки гибридом; условия включения — защит
 * меньше `KEEP_DEFENSE` **и** у соперника в руке 3+ карты (иначе ответа не будет и беречь нечего).
 *
 * `BOT_GENE_STOCK=0` возвращает прежнее поведение — так правка меряется.
 */
export const stockFactor = (weights, { stock = null, hybrid = false, rivalCards = 0 } = {}) => {
  const power = gene('stock', 1);
  if (!(power > 0) || !hybrid) return 1;
  const left = Number(stock);
  if (!Number.isFinite(left)) return 1;
  // запас считает запас защит, а гены задают **отношение** к нему (M7): цель запаса, глубина наказания
  // за нехватку, премия за избыток и осторожность (`reservePreserve` — цена ошибки последним щитом)
  const target = Math.max(0, Number(weights?.reserveTarget ?? KEEP_DEFENSE));
  const low = Math.max(0, Number(weights?.reserveLow) || 0);
  const high = Math.max(0, Number(weights?.reserveHigh) || 0);
  const preserve = Math.max(0, Number(weights?.reservePreserve) || 0);
  if (left >= target) {
    // избыток защит: гибрид можно тратить смелее, но только когда запас явно выше цели
    if (high <= 0 || left - target < 2) return 1;
    return 1 + high * RESERVE_HIGH_STEP;
  }
  if ((Number(rivalCards) || 0) < 3) return 1;

  const depth = Math.max(0, (target - left) / Math.max(1, target));
  const strength = STOCK_ATTACK * power * (1 + preserve) * (1 + low * depth);
  return Math.max(STOCK_FLOOR, 1 - strength);
};

/** Доля признака в 0…1: премии шага приходят нормализованными, но округления их не гарантируют. */
const share01 = value => Math.max(0, Math.min(1, Number(value) || 0));

/**
 * **Опасная дистанция** (`.docs/bot-strategies.md` п. 1): насколько дешевеет шаг в контакт, из которого не
 * бьёшь. Это тот самый размен темпа, на котором опытный игрок и проигрывает: подошёл, потратил действие,
 * не ударил — и получил чужой ход в упор. Порог не ноль: бывают позиции, где подойти выгодно (перевес по
 * колоде, дешёвая приманка), и выключать шаги целиком нельзя — партия встанет.
 */
const CONTACT_PENALTY = 0.55;

export const contactFactor = weights => {
  const power = gene('contact', Number(weights?.contact) || 0);
  if (!(power > 0)) return 1;

  return Math.max(0.2, 1 - CONTACT_PENALTY * Math.min(1, power));
};

/**
 * **Отмены по остатку колоды** (`.docs/bot-strategies.md` п. 5, `counting.js: cancelRiskOf`): обещанная
 * картой польза гасится вероятностью, что у соперника в руке лежит отмена. Карта-отмена живёт в чужой
 * колоде до боя, поэтому «Гробницу» с большим обещанием больше не бьют в полную руку вслепую.
 */
const CANCEL_PREMIUM = 0.8;

const cancelFactor = (weights, risk) => {
  const power = gene('cancel', Number(weights?.cancel) || 0);
  const chance = Math.max(0, Math.min(1, Number(risk) || 0));
  if (!(power > 0) || chance <= 0) return 1;

  return Math.max(0.2, 1 - CANCEL_PREMIUM * power * chance);
};

/** Насколько своя отмена дешевеет, когда ею закрывают удар без свойств и без риска для бойца. */
const CANCEL_DEFENSE = 0.45;

const cancelKeepFactor = (
  weights,
  { cancels = false, save = null, threat = 0, effective = 0 } = {},
) => {
  const power = gene('cancel', Number(weights?.cancel) || 0);
  if (!(power > 0) || cancels !== true) return 1;
  const hp = Number(save?.hp) || 0;
  if (hp <= 0 || Number(threat) <= 0) return 1;
  // карта спасает: урон после защиты сравним с остатком здоровья — тут отмена уместна
  const damage = Math.max(0, Number(threat) - Number(effective));
  if (damage >= hp - 1) return 1;

  return Math.max(0.2, 1 - CANCEL_DEFENSE * power);
};

/** Премия за шаг на **чужую** стихию: там срабатывают карты соперника, и стоять на них ему не дают. */
const FOE_TERRAIN = 2.4;
/** Премия за перекрытие кратчайшего пути чужого героя к моему дешёвому бойцу (в единицах веса шага). */
const FOE_ROUTE = 2.6;
/** Премия за закрытый выход чужого героя: шаг уменьшает число его свободных клеток. */
const FOE_ROOM = 2.2;
/** Премия за шаг в тыл приговорённому важному помощнику (за клетку отрыва, до трёх). */
const FLEE_STEP = 2;

/**
 * Обмен бойцов местами (`SWAP_FIGHTERS`): **герой дороже помощника**. Позиция героя решает партию, а тело
 * помощника — расход, поэтому прирост позиции считается с разным весом (`decide.js: swapDelta`).
 * Числа — из разбора Дороти (`.docs/bot-strategies.md`, «Асимметрия размена»): ×2,5 и ×0,5.
 */
export const SWAP_HERO = 2.5;
export const SWAP_BODY = 0.5;
