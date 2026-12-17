/**
 * Досье пака: что он **может** сделать — с направлением, копиями и источником — и чего **требуют**
 * его же карты. Данные не хранятся: всё читается из `server/content` при первом обращении и кэшируется
 * на героя. Поменяли карту, умение или предмет — сканер видит новое правило сам.
 *
 * Досье — статика («может»). Сколько этого осталось **сейчас** — доза: её считает `threatOf` рядом,
 * по открытому сбросу, живым телам и готовности ресурса. Пересечение двух досье (`свой пак` × `чужой
 * пак`) и даёт разную реакцию у разных героев: давление на руку важно тому, чьи карты просят руку ≥ N,
 * а заморозка — тому, кто без обмена не меняет дистанцию.
 *
 * Словарь признаков маленький и намеренно явный: новое действие в паке, которое здесь не названо,
 * остаётся незамеченным — это и стережёт тест покрытия (`tests/unit/bot/capabilities.test.js`).
 */
import { effectiveAttackRange, blockingStatus } from '#shared/constants/statuses.js';
import { heroes } from '../../server/content/index.js';
import { resourceOf, resourceReady } from './resources.js';

const CACHE = new Map();

/** Виды угроз, которые досье умеет различать и которые кто-то читает. */
export const THREAT_KINDS = ['handPressure', 'status', 'heal'];

/** Действия, которые досье читает как угрозу: имя → вид (направление проверяется отдельно). */
export const THREAT_ACTIONS = {
  SET_HAND_LIMIT: 'handPressure',
  SET_STATUS: 'status',
};

/** Действия, которые досье разбирает, но угрозой не считает (знак дельты, зона, `op`). */
export const HANDLED_ACTIONS = ['SET_HEALTH', 'SET_CARDS', 'SET_COMBAT'];

/** Действия, которые досье **не** читает (перечислены явно — для теста покрытия). */
export const IGNORED_ACTIONS = [
  'SET_ADJACENT',
  'SET_ACTIONS',
  'SET_TURN_BONUS',
  'SET_CELL_TERRAIN',
  'SET_FIGHTER_CELL',
  'SET_ITEM',
  'SET_MOVEMENT',
  'SET_REMEMBER',
  'SET_REVEAL',
  'SET_SKILL',
  'SET_TARGETING',
  'SWAP_FIGHTERS',
  'RECALL_PLAYED_CARD',
  'CLEAR_STATUSES',
  // возврат бойца досье не считает угрозой: потребителя нет (отмена свойств уже покрыта
  // `counting.js: cancelRiskOf`, а возврат — нет), и мёртвые данные хуже отсутствующих
  'REVIVE_FIGHTER',
];

const ENEMY = new Set(['$enemy', 'enemies', 'enemy', 'foe', '$foe']);
const SELF = new Set(['$self', 'self', 'teammate', 'team', '$team']);

/** Направление действия/факта по его параметрам: на врага, на себя или «как выйдет». */
const sideOf = params => {
  const value = String(params?.of ?? params?.side ?? '');
  if (ENEMY.has(value)) return 'enemy';
  if (SELF.has(value)) return 'self';
  return 'any';
};

const deltaOf = action => {
  const raw = action?.delta ?? action?.value;
  return Number.isFinite(Number(raw)) ? Number(raw) : 0;
};

/** Самое сильное лечение пака: удар не сильнее этого за ход не «половина», а почти ничего. */
const healPowerOf = rules => {
  let power = 0;
  for (const rule of rules ?? []) {
    for (const action of rule?.then ?? []) {
      if (String(action?.action ?? '') !== 'SET_HEALTH') continue;
      const delta = deltaOf(action);
      if (delta > power) power = delta;
    }
  }
  return power;
};

/** Требования **своих** карт: что пак просит от своего героя. */
const emptyDemands = () => ({
  hand: 0,
  stillness: false,
  bodies: false,
  terrain: false,
  resource: false,
  // сколько у меня площадных карт: по нему меряется, насколько мне вообще важен чужой рой
  area: 0,
});

/**
 * **Давление на руку** — сколько моих карт отнимает его пак за ход. Два механизма, и у каждого своё
 * число, поэтому досье хранит их списком, а не одной цифрой (`bot/play/prices.js: handPressureOf`):
 *
 * - `limit` — `SET_HAND_LIMIT { of: enemies, value }`: мой лимит падает, и всё сверх него уходит в сброс;
 * - `discard` — мою карту сбрасывают (`SET_CARDS { op: discard, zone: hand }` или выбор сброса в бою
 *   `SET_COMBAT { effect: 'discard' }`).
 *
 * Урона за ширину руки в текущем контенте нет: условия `HAND { of: '$enemy', min }` стоят у сброса и
 * лимита, поэтому цена — **карты**, а не здоровье. Если такой урон появится, это будет третий вид.
 */
const emptyPressure = () => [];

/**
 * Одно правило площади: урон или статус по списку, который связан фактом **многоцелевого** отбора
 * (`areaOf`, `withinOf`, `terrain` или `min ≥ 2`). Одиночная цель, записанная переменной-списком
 * (`FIGHTERS { fighterIds: '$foe' }` → `SET_HEALTH fighterIds: '$foes'`), площадью **не** считается:
 * на этом Дороти получала четыре «площади» из трёх одиночных боёв и одной настоящей карты.
 */
const isAreaRule = rule => {
  // переменная факта (`var: 'foes'`) и ссылка в действии (`'$foes'`) — одно и то же имя без `$`
  const nameOf = value => String(value ?? '').replace(/^\$/, '');
  const multi = new Map();
  for (const fact of [...(rule?.when ?? []), ...(rule?.any ?? []).flat()]) {
    if (String(fact?.fact) !== 'FIGHTERS' || fact?.var == null) continue;
    const params = fact?.params ?? {};
    multi.set(
      nameOf(fact.var),
      params.areaOf != null ||
        params.withinOf != null ||
        params.terrain != null ||
        Number(params.min ?? fact?.min) >= 2,
    );
  }
  for (const action of rule?.then ?? []) {
    const name = String(action?.action ?? '');
    const hurt =
      name === 'SET_HEALTH' && (Number(action?.delta) < 0 || Number(action?.damage) > 0);
    if (name !== 'SET_STATUS' && !hurt) continue;
    const ids = action?.fighterIds ?? action?.fighters;
    const list = Array.isArray(ids) ? ids : [ids];
    if (list.some(id => multi.get(nameOf(id)) === true)) return true;
  }
  return false;
};

/**
 * Требования **своих** карт. `area` — сколько карт пака бьют по площади (карта считается один раз,
 * а не по числу её правил): именно это число значит «сколько тел я снимаю за действие» в цене роя
 * (`bot/play/value.js: swarmPriceOf`).
 */
const scanDemands = (rules, demands) => {
  let area = false;
  for (const rule of rules ?? []) {
    for (const fact of [...(rule?.when ?? []), ...(rule?.any ?? []).flat()]) {
      const name = String(fact?.fact ?? '');
      const params = fact?.params ?? {};
      if (name === 'HAND' && sideOf(params) !== 'enemy') {
        demands.hand = Math.max(demands.hand, Number(params.min) || 0);
      }
      if (name === 'FIGHTERS') {
        // покой читается в двух записях: `movedThisTurn: false` и `movedThisTurn: true, max: 0`
        if (
          params.movedThisTurn === false ||
          (params.movedThisTurn === true && Number(params.max) === 0)
        ) {
          demands.stillness = true;
        }
        if (params.terrain != null) demands.terrain = true;
        if (String(params.side ?? '') === 'self' && Number(params.min) >= 2) demands.bodies = true;
      }
      if (name === 'ITEMS') demands.resource = true;
    }
    if (!area && isAreaRule(rule)) area = true;
  }
  if (area) demands.area += 1;
};

/** Правила пака → записи досье. Один проход по `when`/`any` и по `then` каждого правила. */
const scanRules = (rules, source, id, copies, add, pressure, flags) => {
  for (const rule of rules ?? []) {
    const handFacts = [...(rule?.when ?? []), ...(rule?.any ?? []).flat()].filter(
      fact => String(fact?.fact ?? '') === 'HAND' && sideOf(fact?.params) === 'enemy',
    );
    if (handFacts.length > 0) {
      // правило читает **мою** руку — значит, широкую руку он наказывает
      add('handPressure', source, id, copies);
    }
    for (const action of rule?.then ?? []) {
      const name = String(action?.action ?? '');
      const side = sideOf(action);
      if (name === 'SWAP_FIGHTERS' && action?.ignoreForbids === true) {
        // обмен, на который не действуют запреты (умение Дороти): заморозка его не закрывает
        flags.swapIgnoresForbids = true;
      }
      if (name === 'SET_HAND_LIMIT' && side === 'enemy') {
        add('handPressure', source, id, copies);
        // лимит без числа — это снятие лимита, а не давление: порога у него нет
        const limit = Number(action?.value);
        if (Number.isFinite(limit) && limit > 0) pressure.push({ kind: 'limit', threshold: limit });
      }
      // моя карта в сброс: и обычным действием, и выбором сброса в бою (Снежная королева)
      const discardsHand =
        (name === 'SET_CARDS' &&
          String(action?.zone ?? '') === 'hand' &&
          side === 'enemy' &&
          String(action?.op ?? '') === 'discard') ||
        (name === 'SET_COMBAT' && String(action?.effect ?? '') === 'discard');
      if (discardsHand) {
        add('handPressure', source, id, copies);
        pressure.push({ kind: 'discard', threshold: 0 });
      }
      // вид статуса нужен цене статусов: у `frozen` и `blinded` разная потеря (`bot/play/prices.js`)
      if (name === 'SET_STATUS' && side !== 'self') {
        add('status', source, id, copies, { status: String(action?.status ?? '') });
      }
      if (name === 'SET_HEALTH' && deltaOf(action) > 0) add('heal', source, id, copies);
    }
  }
};

/**
 * Досье героя: базовые числа, помощники, требования своих карт и угрозы из карт, умения и предметов.
 * `copies` — сколько раз это правило есть в паке (карты с `quantity`), источник — `card`/`skill`/`item`.
 */
export const capabilitiesOf = heroId => {
  const key = String(heroId);
  if (CACHE.has(key)) return CACHE.get(key);
  const pack = heroes[key] ?? {};
  const hero = (pack.heroes ?? [])[0] ?? {};
  const threats = {};
  const demands = emptyDemands();
  const pressure = emptyPressure();
  // факты пака не про угрозы, а про его собственные правила: обмен, на который запреты не действуют
  const flags = { swapIgnoresForbids: false };
  let healPower = 0;
  const add = (kind, source, id, copies, extra = {}) => {
    const entry = threats[kind] ?? (threats[kind] = { copies: 0, sources: [] });
    // одно правило источника считается один раз: у умения Снежной два правила (ставит лимит и снимает),
    // но это одна угроза, а не две
    if (entry.sources.some(found => found.source === source && found.id === id)) return;
    entry.sources.push({ source, id, copies, ...extra });
    entry.copies += copies;
  };
  for (const card of pack.cards ?? []) {
    const copies = Math.max(1, Number(card?.quantity) || 1);
    scanRules(card?.rules, 'card', String(card?.id), copies, add, pressure, flags);
    scanDemands(card?.rules, demands);
    healPower = Math.max(healPower, healPowerOf(card?.rules));
  }
  scanRules(pack.skill?.rules, 'skill', 'skill', 1, add, pressure, flags);
  scanDemands(pack.skill?.rules, demands);
  healPower = Math.max(healPower, healPowerOf(pack.skill?.rules));
  for (const item of pack.items ?? []) {
    scanRules(item?.rules, 'item', String(item?.id), 1, add, pressure, flags);
    scanDemands(item?.rules, demands);
    healPower = Math.max(healPower, healPowerOf(item?.rules));
  }
  const assistants = (pack.assistants ?? []).map(entry => ({
    group: String(entry?.group ?? entry?.id ?? ''),
    hp: Number(entry?.hp) || 0,
  }));
  // средний удар своего пака: им меряется, перекрывает ли чужое лечение мой чип-урон
  const attacks = (pack.cards ?? []).filter(
    card => String(card?.type) === 'attack' && Number.isFinite(Number(card?.value)),
  );
  const attack = attacks.length
    ? attacks.reduce((total, card) => total + Number(card.value), 0) / attacks.length
    : 3;
  const capabilities = {
    hero: {
      hp: Number(hero?.hp) || 0,
      move: Number(hero?.move) || 0,
      range: Number(hero?.attackRange) || 0,
    },
    cards: (pack.cards ?? []).length,
    attack,
    healPower,
    assistants,
    // рой — дешёвые тела, а не их число: помощник с 1–2 hp умирает от одной площадной карты
    swarm: assistants.some(entry => entry.hp > 0 && entry.hp <= 2),
    demands,
    // давление на руку — списком механизмов: у каждого свой порог (`bot/play/prices.js`)
    pressure,
    // обмен пака не боится запретов (`SWAP_FIGHTERS { ignoreForbids }`): заморозка его не закрывает,
    // поэтому матчап-множитель к обмену не применяется (`policy.js: withMatchup`)
    swapIgnoresForbids: flags.swapIgnoresForbids,
    threats,
  };
  CACHE.set(key, capabilities);
  return capabilities;
};

const fightersOf = (state, playerId) =>
  (state?.players ?? []).find(player => String(player.id) === String(playerId))?.fighters ?? [];

/**
 * Доза угрозы: сколько её осталось **сейчас**. Карты — копии, ещё не ушедшие в сброс или уничтоженные
 * (сброс и уничтоженные открыты, рука и колода нет, поэтому это нижняя граница); умение и предмет — по
 * готовности ресурса, так лимит руки Снежной не горит до 5 осколков.
 */
const doseOf = (rival, capabilities, kind) => {
  const entry = capabilities.threats?.[kind];
  if (entry == null) return 0;
  const discard = [...(rival?.discard?.cards ?? []), ...(rival?.destroyed?.cards ?? [])];
  let total = 0;
  let alive = 0;
  for (const source of entry.sources) {
    total += source.copies;
    if (source.source === 'card') {
      const used = discard.filter(card => String(card?.id) === String(source.id)).length;
      alive += Math.max(0, source.copies - used);
    } else {
      alive += resourceReady(resourceOf(rival)) ? 1 : 0;
    }
  }
  return total > 0 ? Math.min(1, alive / total) : 0;
};

/**
 * Угроза соперника: досье (что пак **может**) × доза (сколько осталось). Здесь только **данные**:
 * пересечение с моим паком считает потребитель (`value.js` — признаки-потери, `withMatchup` — множители).
 * Так персонализация живёт в одном месте, а не в двух таблицах констант.
 */
export const threatOf = (state, playerId) => {
  const own = fightersOf(state, playerId);
  const myHero = own.find(fighter => String(fighter.type) === 'hero') ?? own[0] ?? null;
  const myRange = myHero == null ? 0 : Math.max(0, effectiveAttackRange(myHero));
  const frozen = own.some(fighter => blockingStatus(fighter, 'teleport') != null);
  // обмен моего пака проходит под заморозкой, если он объявлен с `ignoreForbids` (умение Дороти):
  // матчап-множитель тогда к нему не применяется
  const myHeroId = String(
    (state?.players ?? []).find(player => String(player.id) === String(playerId))?.heroId ?? '',
  );
  const swapFree = myHeroId === '' ? false : capabilitiesOf(myHeroId).swapIgnoresForbids === true;
  const rivals = (state?.players ?? []).filter(player => String(player.id) !== String(playerId));
  const ranged = rivals.some(player =>
    (player?.fighters ?? []).some(
      fighter =>
        (Number(fighter.currentHp) || 0) > 0 && effectiveAttackRange(fighter) > myRange,
    ),
  );
  let handPressure = 0;
  let heal = 0;
  let status = 0;
  let swarm = 0;
  for (const rival of rivals) {
    if (rival?.heroId == null) continue;
    const capabilities = capabilitiesOf(String(rival.heroId));
    handPressure = Math.max(handPressure, doseOf(rival, capabilities, 'handPressure'));
    heal = Math.max(heal, doseOf(rival, capabilities, 'heal'));
    status = Math.max(status, doseOf(rival, capabilities, 'status'));
    if (capabilities.swarm !== true) continue;
    const bodies = (rival.fighters ?? []).filter(
      fighter =>
        String(fighter.type) === 'assistant' &&
        (Number(fighter.currentHp) || 0) > 0 &&
        Number(fighter.currentHp) <= 2,
    ).length;
    if (bodies > 0) swarm = Math.max(swarm, Math.min(1, bodies / 2));
  }
  const threat = { ranged, frozen, swapFree, handPressure, swarm, heal, status };
  if (!ranged && !frozen && handPressure <= 0 && swarm <= 0 && heal <= 0 && status <= 0) {
    return null;
  }
  return threat;
};
