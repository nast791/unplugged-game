import { rules } from '#shared/constants/rules.js';
import { runConditions } from '#shared/facts/run.js';
import { fighterMatchesCard } from '#shared/helpers/cards.js';
import { remainingActions } from '#shared/helpers/turn.js';
import { resolveVars } from '#shared/helpers/vars.js';
import { bonusOutcomes, expectedBonus, expectedRuleShare } from './counting.js';
import { blockedDistances, cellDistances, distanceBetween } from './actionFeatures.js';
import { heroAreaCells } from './features.js';
import { cardById } from './pool.js';
import { gene, genesOf } from './policy.js';
import { enemyPlayersOf } from './teams.js';

/**
 * Оценка **своих** карт и умений: что свойство даёт и чем платит. Единица — примерно одна карта или
 * один шаг, то есть грубая шкала «сколько это стоит для партии», а не точный расчёт урона.
 *
 * Читается содержимое своей карты (`rules`, `options`) или своего умения (`player.skill`): игрок знает
 * свою колоду и свои карты — это не чужая рука, поэтому метрики остаются честными. Доступность ступени
 * проверять не нужно: движок сам помечает недоступный вариант (`disabled`) и не открывает пустое окно.
 *
 * Всё, что не опознали, даёт ноль: незнакомая механика играется как раньше, поэтому новая карта в
 * контенте не ломает поведение бота, а только не получает оценки.
 */
const num = value => (Number.isFinite(Number(value)) ? Number(value) : 0);

const count = value => Math.max(1, num(value) || 1);

/** Цена карты, ушедшей из сброса **обратно в колоду**: это не сброс топлива, а потеря ресурса. */
const MOVE_BACK_COST = 1.5;

/**
 * Надбавка к цене Ослепления за каждого «продолжателя» в руке (потолок — 2): у Евы «Смертельный кусь»,
 * «Пирожочек с начинкой» и «Внезапный огурец» бьют по ослеплённому, и статус без этой связки — половина
 * карты. Так слепота считается началом связки, а не наградой за чужую ошибку (m01226).
 */
const BLIND_SETUP = 1;

/**
 * Цена «значения карт на 1 меньше» у ослеплённого (m02401): статус удешевляет каждый его бой на единицу,
 * а за раунд статуса боёв бывает полтора-два. Берём 1 на цель — это отдельный от дальности выигрыш,
 * который раньше не считался вовсе.
 */
const BLIND_VALUE = 1;

/**
 * Изменение здоровья из действия: движок принимает и `delta` (знак в числе), и `damage` (урон
 * положительным числом). «Зал суда» бьёт `damage: '$n'`, где `n` — число карт эффектов в сбросе: без
 * этой ветки оценка получала `undefined` и давала карте **ноль** пользы при 140 розыгрышах (§74).
 */
const healthDelta = resolved => {
  if (resolved?.delta != null) return num(resolved.delta);
  const damage = num(resolved?.damage);
  return damage === 0 ? 0 : -Math.abs(damage);
};

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/**
 * Ген героя, который сейчас решает (M5). Картам нужны числа из набора (`damageHp`, `damageKill`,
 * `actionValue`, `actionMarginal`), а `weights` в оценку карты не передаются — `situation` строится выше.
 * Берём набор по `heroId` игрока; нет набора — общее значение (нулевой дифф для тестов без героя).
 */
const heroGene = (state, playerId, key, fallback = 0) => {
  const heroId = (state?.players ?? []).find(player => String(player.id) === String(playerId))?.heroId;
  try {
    const value = heroId == null ? undefined : genesOf(String(heroId))?.[key];
    return Number.isFinite(value) ? value : fallback;
  } catch {
    return fallback;
  }
};

/**
 * Экономика руки для оценки карт: сколько карт влезает в мою руку без потерь (`hand`/`limit`), сколько в
 * чужую (`rivalHand`/`rivalLimit`), что у соперника с колодой и сколько стоит его истощение.
 *
 * Зачем это понадобилось. Цена добора — не константа: карта сверх лимита уходит в сброс в конце хода
 * (колода сожжена), а принудительный добор на пустой колоде бьёт всех бойцов владельца на
 * `rules.exhaustionDamage`. Без этих чисел знак пользы у `SET_CARDS { op: 'draw' }` неверен в обе
 * стороны: добор себе при полной руке считался полной пользой, а добор **противнику** — тоже пользой.
 *
 * Лимит руки берётся у **каждого игрока** (`player.handLimit`, иначе `rules.maxHandSize`), а не из правил
 * целиком: умение ставит свой лимит чужой стороне. «Вечная мерзлота» Снежной королевы при 5+ осколках в её
 * сбросе делает `SET_HAND_LIMIT { of: 'enemies', value: 5 }` — лимит 5 получают **её враги**, сама она
 * остаётся на 7 (`server/content/heroes/snow-queen/index.js`).
 */
export const handContext = (state, playerId) => {
  const players = state?.players ?? [];
  const key = String(playerId);
  const mine = players.find(player => String(player.id) === key) ?? null;
  const others = enemyPlayersOf(state, key);
  const limitOf = player => {
    const limit = Number(player?.handLimit);
    return Number.isFinite(limit) && limit > 0 ? limit : rules.maxHandSize;
  };
  const size = player => (player?.hand?.cards ?? []).length;
  const deck = player => (player?.deck?.cards ?? []).length;
  // защитный запас: ответить на удар может `defense` и `hybrid` (гибрид бьёт и защищает). Считается и
  // в руке, и в невышедшей колоде — запас нужен на весь остаток партии, а не на этот ход
  const defensive = card => card != null && ['defense', 'hybrid'].includes(String(card?.type));
  const defenses = player => (player?.hand?.cards ?? []).filter(defensive).length;
  const deckDefenses = player => (player?.deck?.cards ?? []).filter(defensive).length;
  // цена истощения в шкале оценок: 2 за hp героя и 1 за hp помощника — как считается материал стороны
  const material = player =>
    (player?.fighters ?? [])
      .filter(fighter => (Number(fighter.currentHp) || 0) > 0)
      .reduce((total, fighter) => total + (fighter.type === 'hero' ? 1 : 0.5), 0);

  return {
    hand: size(mine),
    limit: limitOf(mine),
    // карты руки по id: цена статуса считается не только по цели, но и по связке в руке (Ева, m01226)
    handIds: (mine?.hand?.cards ?? []).map(card => String(card?.id ?? '')),
    // запас защит: рука + колода (`policy.js: stockFactor`, ген `stock`)
    defenses: defenses(mine),
    deckDefenses: deckDefenses(mine),
    rivalHand: others.reduce((total, player) => total + size(player), 0),
    rivalLimit: others.length > 0 ? Math.min(...others.map(limitOf)) : rules.maxHandSize,
    rivalDeck: others.reduce((total, player) => total + deck(player), 0),
    rivalMaterial: others.reduce((total, player) => total + material(player), 0),
    exhaust: Number(rules.exhaustionDamage) || 0,
    // остаток действий активного игрока и мой ли он: «закончить чужой ход» (`SET_ACTIONS { to }`) —
    // польза только в чужой ход, в свой это цена
    // остаток действий после идущего (`remainingActions`): обещание «закончить чужой ход» считается
    // так же, как до появления жизненного цикла действия
    actionsLeft: remainingActions(state),
    turnMine: mine != null && String(state?.turn?.playerId) === key,
    // числа героя для оценки карт (M5): урон, добивание, цена действия и его предельная стоимость
    genes: (() => {
      try {
        return mine?.heroId == null ? null : genesOf(String(mine.heroId));
      } catch {
        return null;
      }
    })(),
    // стол: обещание карты читает цель (`SET_STATUS` по дальнику, `statusOnPass` у перемещения)
    board: players.flatMap(player =>
      (player?.fighters ?? []).map(fighter => ({
        id: String(fighter.id),
        ownerId: String(player.id),
        mine: String(player.id) === key,
        // чья сторона: слепота своих и союзников — цена, а не польза (Ева, «Сюрприз в тапках»)
        side:
          String(player.id) === key
            ? 'self'
            : mine?.team != null &&
                player?.team != null &&
                String(player.team) === String(mine.team)
              ? 'teammate'
              : 'opponent',
        type: String(fighter.type ?? ''),
        range: Number(fighter.attackRange) || 1,
        // шаг нужен цене заморозки: заморозка отнимает именно его (и телепорт) до конца хода цели
        move: Number(fighter.move) || 0,
        hp: Number(fighter.currentHp) || 0,
        position: fighter.currentPosition == null ? null : String(fighter.currentPosition),
      })),
    ),
    // жетоны жизни героя (Ева): активные — это и броня, и цена карт, и пороги
    lives: (mine?.items ?? []).filter(
      item => String(item.group ?? item.id) === 'life' && String(item.state) === 'active',
    ).length,
    // числа открытой битвы с моей стороны: «обнулить чужое значение» стоит снятого урона, а не константы
    ...combatNumbersOf(state, key),
  };
};

/** Числа открытой битвы глазами игрока: `{ combatTheirs, combatMine }`, вне боя — нули. */
const combatNumbersOf = (state, key) => {
  const combat = state?.combat ?? null;
  if (combat == null) return { combatTheirs: 0, combatMine: 0 };
  const mineAttacks = String(combat.attackerPlayerId) === String(key);
  const mineDefends = String(combat.defenderPlayerId) === String(key);
  if (!mineAttacks && !mineDefends) return { combatTheirs: 0, combatMine: 0 };

  return {
    combatTheirs: Number(mineAttacks ? combat.defenseValue : combat.attackValue) || 0,
    combatMine: Number(mineAttacks ? combat.attackValue : combat.defenseValue) || 0,
  };
};

/**
 * Добор карт: знак зависит от того, **чья** рука наполняется.
 *
 * - **себе** — польза, но только та часть, что влезает в лимит; карты сверх него уходят в сброс в конце
 *   хода, то есть колода сожжена (та же цена, что у добора на сброс с колоды — 0,5 за карту);
 * - **противнику** — цена: его карты его и усиливают. Плюсом становится только перебор его руки и
 *   пустая его колода: за карту, которой не нашлось, все его бойцы получают истощение (карта — 2 hp
 *   героя, помощник — половина).
 *
 * Без контекста (окно варианта свойства без состояния) берётся прежняя цена за карту — знак всё равно
 * верный, потому что сторона известна из самого действия.
 */
const drawWorth = (amount, side, context) => {
  if (isOpponent(side)) {
    if (context != null && Number(context.rivalDeck) <= 0) {
      const burn = 2 * Number(context.exhaust) * Number(context.rivalMaterial);
      return { value: burn * amount };
    }
    if (context == null) return { cost: 1.5 * amount };
    const room = Math.max(0, Number(context.rivalLimit) - Number(context.rivalHand));
    const fed = Math.min(amount, room);
    return { value: 1.5 * (amount - fed), cost: 1.5 * fed };
  }
  if (context == null) return { value: 1.5 * amount };
  const room = Math.max(0, Number(context.limit) - Number(context.hand));
  const kept = Math.min(amount, room);
  return { value: 1.5 * kept, cost: 0.5 * (amount - kept) };
};

/** Сторона бойца из факта `COMBAT`: `select`/`player: 'opponent'` — чужой, остальное неизвестно. */
const combatSide = fact => {
  if (String(fact?.fact) !== 'COMBAT') return null;
  const side = fact.params?.select ?? fact.params?.player;
  return side == null ? null : String(side);
};

/** Роли стороны: сторона переменной читается и из `of: 'opponent'`, и из переменной, из которой взят `of`. */
const varSides = rule => {
  const sides = {};
  const collect = list => {
    for (const fact of list ?? []) {
      if (fact?.var == null) continue;
      // явная `side` важнее; `of: 'opponent'` — это роль; `of: '$enemy'` — та же сторона, что у `$enemy`
      // (`FIGHTERS { of: '$enemy', type: 'hero' }`: бойцы того же чужого игрока)
      let side = fact.params?.side ?? combatSide(fact);
      const of = String(fact.params?.of ?? '');
      if (side == null && SIDE_ROLES.includes(of)) side = of;
      if (side == null && of.startsWith('$') && sides[of.slice(1)] != null) side = sides[of.slice(1)];
      if (side != null) sides[String(fact.var)] = String(side);
    }
  };

  collect(rule?.when);
  for (const branch of rule?.any ?? []) collect(branch);
  return sides;
};

/**
 * Чья сторона у действия: явная (`side: 'opponent'`) важнее выведенной из `$переменной`
 * (переменная взята фактом `FIGHTERS { side }`), иначе `self` — правила пишутся от лица владельца.
 * Словарь сторон контента: `self`, `opponent`, `teammate` (плюс `attack`/`defense` в правке боя).
 */
const isOpponent = side => side === 'opponent' || side === 'enemy';

/** Роли стороны, которые движок понимает в `of` (`shared/helpers/base.js: playerByRole`). */
const SIDE_ROLES = ['self', 'opponent', 'enemy', 'teammate'];

const sideOf = (action, sides) => {
  if (action.side != null) return String(action.side);
  // `of: 'opponent'` — это сторона, а не переменная: так правила зовут противника, не заводя переменную
  // («Клёв в темноте» Снежной королевы). Без этой ветки сброс чужой карты читался как сброс своей.
  if (action.of != null && SIDE_ROLES.includes(String(action.of))) return String(action.of);
  const refs = [action.fighterIds, action.fighters, action.of, action.cardIds]
    .flatMap(value => (Array.isArray(value) ? value : [value]))
    .map(value => String(value ?? ''));
  for (const ref of refs) {
    const name = ref.startsWith('$') ? ref.slice(1) : null;
    if (name && sides[name]) return sides[name];
  }
  return 'self';
};

/** Карты руки игрока по id: связки статуса считаются по ним, а не по размеру руки. */
const handIdsOf = (state, playerId) =>
  (
    (state?.players ?? []).find(player => String(player.id) === String(playerId))?.hand?.cards ?? []
  ).map(card => String(card?.id ?? ''));

/**
 * Факты правила вместе с альтернативами `any` (`[{ COMBAT }, { FIGHTERS status }]` — так «Пирожочек с
 * начинкой» включает исход «цель под Ослеплением» наравне с победой).
 */
const ruleFacts = rule => [...(rule?.when ?? []), ...(rule?.any ?? []).flat()];

/** Сколько карт в руке включаются по ослеплённому бойцу (`FIGHTERS { status: 'blinded' }`). */
const blindFollowUps = handIds =>
  (handIds ?? []).filter(id =>
    (cardById(id)?.rules ?? []).some(rule =>
      ruleFacts(rule).some(
        fact => String(fact?.fact) === 'FIGHTERS' && String(fact?.params?.status ?? '') === 'blinded',
      ),
    ),
  ).length;

/** Ходит ли карта сквозь чужих (`SET_MOVEMENT { throughEnemies }` — «Тыгыдык», «Пепельный ветер»). */
const walksThroughEnemies = card =>
  (card?.rules ?? []).some(rule =>
    (rule?.then ?? []).some(action => action?.throughEnemies === true),
  );

/**
 * Сколько шагов срезает проход сквозь чужих: путь к **чужому герою**, если тела считать стеной, минус
 * свободный путь до него. Цель — герой, а не ближайшее тело: сквозь строй идут, чтобы дотянуться до
 * героя, а не до заслона. Ноль — стены нет, и «через строй» не даёт ничего сверх обычного шага
 * (m01451: стена из духов Ифрита обходится именно так).
 */
const passWall = (state, playerId) => {
  const players = state?.players ?? [];
  const mine = players.find(player => String(player?.id) === String(playerId));
  const hero = (mine?.fighters ?? []).find(
    fighter => String(fighter?.type) === 'hero' && Number(fighter?.currentHp) > 0,
  );
  if (hero?.currentPosition == null) return 0;

  const foes = enemyPlayersOf(state, playerId)
    .flatMap(player => player?.fighters ?? [])
    .filter(fighter => fighter?.currentPosition != null && Number(fighter?.currentHp) > 0);
  // цель — чужой герой; если героев не осталось (партия заканчивается), берём любое тело
  const targets = foes.filter(fighter => String(fighter?.type) === 'hero');
  const pool = targets.length > 0 ? targets : foes;
  if (pool.length === 0) return 0;

  const free = cellDistances(state, hero.currentPosition);
  let goal = null;
  for (const foe of pool) {
    const cell = String(foe.currentPosition);
    const distance = free.get(cell);
    if (!Number.isFinite(distance)) continue;
    if (goal == null || distance < goal.distance) goal = { cell, distance };
  }
  if (goal == null) return 0;

  // стена считается только из чужих тел: свои проходимы всегда (`canPassThroughTeammates`)
  const through = blockedDistances(state, hero.currentPosition, {
    viewerId: playerId,
    goal: goal.cell,
  });
  const blocked = through.get(goal.cell);
  if (!Number.isFinite(blocked)) return 0;
  return Math.min(3, Math.max(0, blocked - goal.distance));
};

/**
 * Что делает один экшен правила: польза и цена в единицах шкалы.
 *
 * `resolved` — тот же экшен с подставленными `$переменными`: **числа** берутся из него (`count`,
 * `value`, `delta`, `to`), а `side` и `op` — из исходного действия, потому что сторона выводится из
 * ссылки `$переменная` (`sideOf`), а в подставленном экшене там уже стоит id игрока.
 */
const actionWorth = (action, sides, resolved = action, context = null) => {
  const side = sideOf(action, sides);
  const amount = count(resolved.count ?? resolved.value ?? resolved.delta);

  switch (action.action) {
    // бонус следующего удара: ценность та же, что у прибавки к значению боя — половина за пункт.
    // `attack` тратится один раз в `resolveCombat`; остальные поля пока только форма.
    case 'SET_TURN_BONUS': {
      const key = String(action.key ?? '');
      const delta = num(resolved.delta);
      if (key !== 'attack' || !delta) return {};
      return delta > 0 ? { value: 0.5 * delta } : { cost: 0.5 * Math.abs(delta) };
    }

    // действие — самая дорогая валюта партии: за него платят картой
    case 'SET_ACTIONS': {
      const delta = num(resolved.delta);
      // цена действия и его предельная стоимость — из набора героя (M5): обнулённые действия стоят
      // не «по 3», а по `actionValue`, а каждое следующее сверх первого — ещё и `actionMarginal`
      const actionValue = Math.max(0, Number(context?.genes?.actionValue ?? 3));
      const marginal = Math.max(0, Number(context?.genes?.actionMarginal ?? 0));
      const worthOf = count => actionValue * count + actionValue * marginal * Math.max(0, count - 1);
      // `to` — сколько действий **останется** (`SET_ACTIONS { to: 0 }` — «закончите ход оппонента»):
      // ценность — снятые действия активного игрока, и она есть только в чужой ход
      const to = resolved.to == null ? null : num(resolved.to);
      if (to != null && context != null) {
        const removed = Math.max(0, Number(context.actionsLeft) - to);
        if (removed === 0) return {};
        return context.turnMine === true ? { cost: worthOf(removed) } : { value: worthOf(removed) };
      }
      if (!delta) return {};
      return delta > 0 ? { value: worthOf(delta) } : { cost: worthOf(Math.abs(delta)) };
    }

    case 'SET_CARDS': {
      if (action.op === 'draw') return drawWorth(amount, side, context);
      // сброс чужой руки — польза, своей — цена; сброс с колоды дешевле (верхняя карта и так ушла бы).
      // Цена зависит от **размера** чужой руки (`discardWorth`, M7c): при пустой руке сбрасывать нечего,
      // при полной сброс дешевле — карту всё равно сожгут лимитом
      if (action.op === 'discard') {
        if (isOpponent(side)) {
          const power = Math.max(0, Number(context?.genes?.discardWorth ?? 1));
          const handSize = context?.rivalHand;
          // без сведений о руке множителя нет: «неизвестно» — не «пусто»
          const scale =
            handSize == null ? 1 : handSize <= 0 ? 0 : clamp(1 + (2 - handSize) / 4, 0.5, 1.5);
          return { value: 1.5 * amount * power * scale };
        }
        return { cost: (action.from === 'deck' ? 0.5 : 1.5) * amount };
      }
      if (action.op === 'destroy') {
        // безвозвратная потеря карты из сброса — та же цена, что у сброса из руки; ген `discardWorth`
        // уже применяется к сбросу карты, поэтому «Печать Маат» больше не оценивается константой
        if (isOpponent(side)) {
          const power = Math.max(0, Number(context?.genes?.discardWorth ?? 1));
          return { value: 1.5 * amount * power };
        }
        return { cost: 1.5 * amount };
      }
      // перекладывание из сброса в колоду: у Снежной королевы сброс — это **счётчик осколков**, и карта,
      // ушедшая из него, роняет порог её карт. «Кристальный резонанс» платил за это плюсом 0,5, то есть
      // сброс осколка считался пользой (`.docs/bot-strategies.md`, «не замешивать осколок обратно»)
      if (action.op === 'move') {
        const toDeck = String(action.to ?? '') === 'deck';
        const toHand = String(action.to ?? '') === 'hand';
        if (String(action.from) === 'discard' && toDeck && gene('resonance', 1) > 0) {
          return { cost: MOVE_BACK_COST * amount };
        }
        return toHand ? { value: 1.5 * amount } : { value: 0.5 * amount };
      }
      return { value: 0.5 * amount };
    }

    // ресурс героя: заряд — польза, трата — цена (предметы героя, пелена Анубиса)
    case 'SET_ITEM': {
      if (action.to === 'active') return { value: 2 * amount };
      // жетон жизни (Ева) — это броня и порог одновременно: последний стоит дороже остальных,
      // иначе бот платил бы им за свойство на пустом месте
      const life = String(action.group ?? action.itemId ?? '').startsWith('life');
      if (life && action.from === 'active' && context != null) {
        return { cost: (Number(context.lives) <= 1 ? 3 : 1.5) * amount };
      }
      if (action.to === 'inactive' || action.from === 'active') return { cost: 1 * amount };
      return { value: 1 * amount };
    }

    // здоровье: своим — лечение, чужим — урон; неизвестная сторона считается нейтрально
    case 'SET_HEALTH': {
      const delta = healthDelta(resolved);
      if (!delta) return {};
      // площадь: цель — список. Разрешённый список считаем напрямую, неразрешённый `$foes` —
      // по столу (`context.board`), иначе окно свойства платило за одну цель вместо трёх
      const ids = resolved?.fighterIds;
      let targets = Array.isArray(ids) ? Math.max(1, ids.length) : 1;
      if (
        typeof ids === 'string' &&
        ['$foes', '$enemies', '$heroes', '$targets', '$pickedFighters', '$pair', '$group'].includes(ids) &&
        Array.isArray(context?.board)
      ) {
        const mine = !isOpponent(side);
        targets = Math.max(
          1,
          context.board.filter(entry => (mine ? entry.mine === true : entry.mine === false)).length,
        );
      }
      // урон чужому — по цене единицы из набора (M5); скачок за снятие добавляет `listHealthWorth`,
      // где остаток здоровья цели известен
      const damageHp = Math.max(0, Number(context?.genes?.damageHp ?? 2)) * targets;
      if (isOpponent(side)) {
        return delta < 0 ? { value: damageHp * Math.abs(delta) } : { cost: 1 * delta };
      }
      if (side === 'self' || side === 'teammate') {
        return delta > 0 ? { value: targets * delta } : { cost: 1 * Math.abs(delta) };
      }
      return { value: 0.5 * targets * Math.abs(delta) };
    }

    // правка боя: «значение карты становится N» и отмена свойств противника
    case 'SET_COMBAT': {
      if (action.op === 'cancelEffects') return { value: 3 };
      // защитник выбрасывает выложенную карту и обязан ответить **другой** защитой или гибридом; нет
      // второй — его защита 0. Цена падает с размером его руки: из двух карт одна уже сыграна в бой.
      // `defenseStrip` (M7c) — насколько снятие защиты ценится сверх этого: у врага с запасом защит
      // выложенная карта обнуляется, и это дороже простого сброса из руки
      if (action.op === 'replaceDefense') {
        const hand = Math.max(0, Number(context?.rivalHand) || 0);
        const strip = Math.max(0, Number(context?.genes?.defenseStrip ?? 1));
        const stock = Math.max(0, Number(context?.defenses) || 0);
        return { value: (hand <= 2 ? 3 : 1.5) * strip + (stock >= 2 ? 1.5 * strip : 0) };
      }
      if (action.op === 'swapValues') {
        const mine = Number(context?.combatMine) || 0;
        const theirs = Number(context?.combatTheirs) || 0;
        // знак обязателен: чужая карта сильнее — разница в нашу пользу, слабее — обмен ухудшает
        // нашу карту; нулевая оценка вредного обмена заставляла играть «Зеркало» в минус
        return { value: 0.5 * (theirs - mine) };
      }
      if (action.op === 'value') {
        const delta = num(resolved.delta);
        if (delta) return { value: 0.5 * Math.abs(delta) };
        const to = num(resolved.to);
        // обнуление чужой карты — это снятый урон: пока бой открыт, оба числа известны, и свойство
        // стоит тем дороже, чем крупнее удар; без чисел — прежняя оценка 2
        if (isOpponent(side) && to === 0) {
          const prevented = Math.max(
            0,
            Math.min(7, Number(context?.combatTheirs ?? 0) - Number(context?.combatMine ?? 0)),
          );
          return { value: Math.max(2, 0.5 * prevented) };
        }
        // своему бойцу число поднимают, чужому — обнуляют: второе ценнее
        return isOpponent(side) ? { value: 2 } : { value: 0.5 * Math.max(0, to) };
      }
      return {};
    }

    // перемещение: сам шаг стоит 1,5, а длина, проход сквозь строй и проход с уроном или кражей
    // добавляют по своей шкале. Сколько бойцов реально стоит на маршруте, оценка не знает (маршрут
    // считается в партии по карте), поэтому урон и кража берутся по одному разу за пункт — движок
    // бьёт каждого пройденного не больше одного раза за окно
    case 'SET_MOVEMENT': {
      const budget = num(action.budget);
      let value = 1.5;
      // каждый шаг сверх первого дешевле первого: дальний манёвр — это свобода, а не второй ход
      if (budget > 1) value += 0.25 * (budget - 1);
      // проход сквозь чужих срезает стену на пути: цена растёт с её толщиной, а не стоит всегда полкарты
      if (action.throughEnemies === true) {
        const wall = Math.max(0, Number(context?.wall) || 0);
        value += (0.5 + wall) * Math.max(0, Number(gene('passwall', 1)) || 0);
      }
      // урон чужому бойцу и лечение себе — по шкале `SET_HEALTH`, но вполовину: урон на проходе
      // не гарантирован (врагов на маршруте может и не быть), а маршрут оценке неизвестен
      value += 1 * Math.max(0, num(action.damageOnPass));
      value += 1 * Math.max(0, num(action.healOnPass));
      return { value };
    }
    // временная стихия клетки: лава под своим героем кормит пакет Ифрита, остальное — мелочь
    case 'SET_CELL_TERRAIN': {
      if (action.op === 'clear') return {};
      return String(action.terrain ?? '') === 'lava' ? { value: 1.2 } : { value: 0.4 };
    }
    case 'REVIVE_FIGHTER':
      return { value: 4 };
    case 'SET_FIGHTER_CELL':
    case 'SWAP_FIGHTERS':
      return { value: 1 };
    // лимит руки — не мелкая польза: под него уходит то, что враг может держать. Снежная королева роняет
    // чужой лимит до 5 при 5+ осколках (`server/content/heroes/snow-queen/index.js`), а цена — сколько
    // карт он обязан сбросить сверх нового лимита (m02201)
    case 'SET_HAND_LIMIT': {
      const limit = num(action.value);
      const rivalHand = num(context?.rivalHand);
      if (!(limit > 0) || !(rivalHand > limit)) return { value: 0.5 };
      return { value: Math.min(3, 1.5 * (rivalHand - limit)) };
    }
    case 'SET_REVEAL':
    case 'RECALL_PLAYED_CARD':
      return { value: 0.5 };
    // заморозка отнимает у бойца шаг и телепорт до конца хода — это дороже прочих статусов на полкарты.
    // «Ослепление» режет дальность до 1: по дальнику это снятие его преимущества, по ближнику — мелочь
    case 'SET_STATUS': {
      const status = String(action.status ?? '');

      const ids = [resolved.fighterIds ?? resolved.fighters ?? action.fighterIds]
        .flat(3)
        .map(entry => String(entry?.fighterId ?? entry?.id ?? entry ?? ''))
        .filter(Boolean);
      const board = context?.board ?? [];
      const targets = ids.length > 0 ? board.filter(entry => ids.includes(entry.id)) : [];
      const enemyTargets = targets.filter(entry => String(entry.side ?? 'opponent') === 'opponent');
      const friendlyTargets = targets.filter(entry => {
        const side = String(entry.side ?? '');
        return side === 'self' || side === 'teammate';
      });
      const rangeLoss = entry => Math.min(2, Math.max(0, Number(entry.range) - 1));

      // заморозка отнимает шаг и телепорт до конца хода цели, поэтому цена — по тому, что она теряет:
      // герой с шагом 3 теряет больше, чем тело с шагом 1 (m02201). Без цели — «примерно герой»
      if (status === 'frozen') {
        if (targets.length === 0) return { value: 2 };
        const costOf = entry =>
          entry.type === 'hero' ? Math.min(3, 1 + 0.5 * Math.max(2, entry.move)) : 1;
        const gain = enemyTargets.reduce((total, entry) => total + costOf(entry), 0);
        const cost = friendlyTargets.reduce((total, entry) => total + costOf(entry), 0);
        return { value: Math.max(0, gain - cost) };
      }
      if (status !== 'blinded') return { value: 0.5 };

      // слепота — ещё и вход в связку: под неё в руке может лежать карта, которая без статуса слабее.
      // Считается и без цели: обещание карты цели ещё не знает, а связка в руке уже известна.
      // Свои и союзники — цена: их дальность и значение тоже падают, а связка работает по чужому.
      const setup =
        enemyTargets.length === 0 && targets.length > 0
          ? 0
          : Math.min(2, BLIND_SETUP * blindFollowUps(context?.handIds));
      if (targets.length === 0) return { value: 0.5 + setup };

      // дальность выше 1 — у цели есть что терять: 2 на единицу преимущества, но не больше 2 с цели.
      // Плюс «−1 к значению карт» (m02401): каждый бой с ослеплённым идёт в её пользу на единицу, а боёв
      // за раунд статуса бывает полтора-два — берём 1 на цель
      const gain =
        enemyTargets.reduce((total, entry) => total + rangeLoss(entry), 0) +
        BLIND_VALUE * enemyTargets.length;
      const cost =
        friendlyTargets.reduce((total, entry) => total + rangeLoss(entry), 0) +
        BLIND_VALUE * friendlyTargets.length;
      return { value: Math.max(0, gain - cost) + setup };
    }

    // окно выбора само по себе ничего не даёт: его исход считает правило момента `picked`
    default:
      return {};
  }
};

/** Сумма по цепочке действий правила. */
const listWorth = (list, sides, context = null) => {
  let value = 0;
  let cost = 0;

  for (const action of list ?? []) {
    const worth = actionWorth(action, sides, action, context);
    value += worth.value ?? 0;
    cost += worth.cost ?? 0;
  }

  return { value, cost };
};

/** Варианты, которые правило разбирает в моменте `picked`: `PICKED { is: 'spend1' }`. */
const pickedOptions = rule => {
  const found = [];
  const collect = list => {
    for (const fact of list ?? []) {
      if (String(fact?.fact) === 'PICKED' && fact.params?.is != null)
        found.push(String(fact.params.is));
    }
  };

  collect(rule?.when);
  for (const branch of rule?.any ?? []) collect(branch);
  return found;
};

/**
 * Цена и польза варианта свойства. `card` — своя карта или своё умение (у обоих есть `rules` и
 * `options`); вариант ищется по правилам момента `picked`, которые на него ссылаются.
 * `known: false` — вариант не опознан (оценки нет, вес остаётся нейтральным).
 *
 * `context` — экономика руки (`handContext`): без него добор оценивается по числу карт, а с ним — по
 * тому, сколько из них влезет в руку.
 */
export const optionWorth = (card, optionId, context = null) => {
  let value = 0;
  let cost = 0;
  let known = false;

  for (const rule of card?.rules ?? []) {
    if (rule?.moment !== 'picked') continue;
    if (!pickedOptions(rule).includes(String(optionId))) continue;
    const worth = listWorth(rule.then, varSides(rule), context);
    value += worth.value;
    cost += worth.cost;
    if (worth.value || worth.cost) known = true;
  }

  return { value, cost, known };
};

/**
 * Цена и польза выбора бойца в окне **способности**: правило момента `picked` платит выбранным бойцом
 * (`SET_HEALTH { fighterIds: '$picked', delta: -1 }`) и что-то за это даёт (`SET_ACTIONS { delta: 1 }`).
 * Так «Пламя преисподней» Ифрита оценивается по своим же правилам, а не как один клик по бойцу
 * (`.docs/tasks.md`, «значимость дополнительного действия»).
 *
 * Правила с явным `PICKED { is }` — это окно вариантов свойства, его считает `optionWorth`; правила без
 * ссылки на `$picked` (окно выбирает цель для чего-то другого) сюда не входят: у них своя цена, которую
 * окно уже учитывает через выбор цели. `side` — чья сторона у выбранного бойца (`self` — свой).
 */
export const pickedCandidateWorth = (source, { side = 'self', context = null } = {}) => {
  let value = 0;
  let cost = 0;
  let known = false;

  for (const rule of source?.rules ?? []) {
    if (rule?.moment !== 'picked') continue;
    if (pickedOptions(rule).length > 0) continue;
    if (!JSON.stringify(rule.then ?? []).includes('$picked')) continue;
    const worth = listWorth(rule.then, { ...varSides(rule), picked: side }, context);
    value += worth.value;
    cost += worth.cost;
    if (worth.value || worth.cost) known = true;
  }

  return { value, cost, known };
};

/**
 * Сила карты в бою: число карты (`value`), а не усиление (`bonus`). Усиление — это топливо, оно
 * считается отдельно (`cardCostWeight`), поэтому в бою карты сравниваются по числу.
 */
export const attackStrength = card => Math.max(0, num(card?.value));

/**
 * Моменты, на которых правило меняет саму карту боя: вскрытие числа, мгновенный эффект и исход.
 * Момент `picked` сюда не входит — это выбор варианта свойства, его считает `optionWorth`.
 */
const PROMISE_MOMENTS = new Set(['immediately', 'duringCombat', 'afterCombat', 'lost']);

/** Свойства боя, которых до расчёта не существует: обещать их нельзя (и подглядывать в них тоже). */
const UNKNOWABLE = ['winner', 'bonus', 'effects'];

/** Сколько урона сама карта наносит бойцам группы: по этому числу решается, погибнет ли тело. */
const selfDamageToGroup = (card, group) => {
  let damage = 0;
  for (const rule of card?.rules ?? []) {
    const bound = new Set(
      (rule?.when ?? [])
        .filter(fact => String(fact?.params?.group ?? '') === String(group) && fact?.var != null)
        .map(fact => String(fact.var)),
    );
    for (const action of rule?.then ?? []) {
      const ref = String(action?.fighterIds ?? '');
      if (!ref.startsWith('$') || !bound.has(ref.slice(1))) continue;
      if (String(action.action) === 'SET_HEALTH' && num(action.delta) < 0) {
        damage += Math.abs(num(action.delta));
      }
    }
  }

  return damage;
};

/**
 * Сбудется ли гибель от этой карты (`DEATH { group, source }`, момент `lost`). Условие проверяется не
 * фактом (гибели ещё нет), а арифметикой: у моей группы должен быть боец, которому урона этой карты
 * хватает, чтобы умереть. Так «Холодный расчёт» (4, бонус 3) обещает +1 действие только при вороне с 1 hp.
 */
const deathPromised = (state, playerId, card, params) => {
  const group = String(params?.group ?? '');
  const source = String(params?.source ?? '');
  if (group === '' || source === '' || String(card?.id ?? '') !== source) return false;
  const damage = selfDamageToGroup(card, group);
  if (damage <= 0) return false;
  const mine = (state?.players ?? []).find(player => String(player.id) === String(playerId));
  return (mine?.fighters ?? []).some(
    fighter =>
      String(fighter.group ?? fighter.id) === group &&
      (Number(fighter.currentHp) || 0) > 0 &&
      (Number(fighter.currentHp) || 0) <= damage,
  );
};

/**
 * Мои бойцы, которыми эту карту можно объявить: в будущем бою «своя сторона» — тот, кем я ударю.
 * До объявления карты он ещё не выбран, поэтому обещание считается возможным, если подходит **любой**
 * из них (карта с привязкой — только свои бойцы этого вида, `fighterMatchesCard`).
 */
const ownFightersFor = (state, playerId, card) =>
  ((state.players ?? []).find(player => String(player.id) === String(playerId))?.fighters ?? [])
    .filter(
      fighter =>
        (Number(fighter.currentHp) || 0) > 0 &&
        fighter.currentPosition != null &&
        fighterMatchesCard(fighter, card ?? {}),
    )
    .map(fighter => String(fighter.id));

/**
 * Проверить условия правила на живом состоянии: связывает переменные фактов с бойцами сторон
 * (`$heroes`, `$foes`), а нечитаемые до расчёта боя факты (`COMBAT` без открытого боя) заменяет
 * выбранной целью. Возвращает `{ ok, vars, pending }` — как `runConditions`.
 *
 * Общий для обещания боя (`cardPromise`) и пользы эффекта (`effectWorth`): оба отвечают на один вопрос
 * «сработает ли это правило **сейчас**», различается только список разбираемых моментов.
 *
 * **Скрытые числа боя оцениваются по остатку колоды** (`.docs/bot-strategies.md`, весы Анубиса). Усиление
 * чужой карты (`COMBAT { bonus: 'opponent' }`) и наличие у неё свойств (`COMBAT { effects: 'opponent' }`)
 * до вскрытия неизвестны, поэтому раньше правило отбрасывалось целиком — и «Помилование»/«Наказание»
 * Анубиса не обещали ничего. Теперь своё усиление берётся из своей карты (оно известно), чужое — из
 * **распределения** по невышедшим картам соперника (`counting.js: bonusOutcomes`): обе половины весов
 * оцениваются по своим исходам и взвешиваются их вероятностями. `BOT_GENE_ESTIMATE=0` возвращает прежнее
 * «не обещаем».
 *
 * **Номер действия** (`AP { action }`) читается с поправкой на само объявление: карта — это и есть
 * действие, и к моменту её правил (`immediately`, `duringCombat`, `effect`) её маркер уже стоит
 * (`state.action.number`). Поэтому окно, которое открывается **этим** действием, считается наступившим;
 * окно впереди помечает правило `pending` (обещание не сейчас), а пройденное окно правило убивает.
 */
const withinBounds = (params, value, vars) => {
  const bounds = ['min', 'max', 'over', 'under'].filter(
    key => params[key] != null && params[key] !== '',
  );
  return bounds.every(key => {
    const raw = params[key];
    const ref = String(raw).startsWith('$') ? vars[String(raw).slice(1)] : raw;
    const limit = Array.isArray(ref) ? Number.NaN : Number(ref);
    if (!Number.isFinite(limit)) return false;
    if (key === 'min') return value >= limit;
    if (key === 'max') return value <= limit;
    if (key === 'over') return value > limit;
    return value < limit;
  });
};

/**
 * Сторона боя, чьё усиление оценивается распределением: `opponent`/`enemy` — чужая карта. Своя (`self`)
 * известна, а `attacker`/`defender` зависит от роли в бою, которую при объявлении не знаем.
 */
const estimatedBonusSide = params => {
  const side = String(params?.bonus ?? '');
  if (side === '') return null;
  return isOpponent(side) ? 'opponent' : side === 'self' ? 'self' : null;
};

const conditionsFor = (
  rule,
  state,
  playerId,
  { target = null, open = false, bonusValue = null } = {},
) => {
  const bound = {};
  let usable = true;
  let pending = false;
  const ownCard = rule?.card ?? null;
  // в дуэли соперник один: его рука видна по размеру, поэтому `$enemy`, который связывал факт
  // `COMBAT { player: 'opponent' }`, разрешается и без объявленного боя
  const rivals = enemyPlayersOf(state, playerId);
  // уже связанные переменные подставляются в **параметры** следующих фактов: `HAND { of: '$enemy' }`
  // движок сам не разворачивает, поэтому без подстановки условие на чужую руку не срабатывало никогда
  const bindRefs = fact => {
    const params = fact?.params ?? {};
    const resolved = {};
    for (const [key, value] of Object.entries(params)) {
      const name = typeof value === 'string' && value.startsWith('$') ? value.slice(1) : null;
      resolved[key] = name != null && bound[name] != null ? bound[name] : value;
    }
    return { ...fact, params: resolved };
  };
  const strip = list => {
    const kept = [];
    for (const fact of list ?? []) {
      // номер действия: объявляемая карта — уже действие, поэтому `now` — это её номер в ходу
      if (String(fact?.fact) === 'AP') {
        const turn = state?.turn ?? {};
        const total = Number(turn.actionsTotal) || 0;
        const spent = Math.max(0, total - (Number(turn.actionsLeft) || 0));
        const now = spent + (String(turn.playerId ?? '') === String(playerId) ? 1 : 0);
        const action = fact.params?.action == null ? null : Number(fact.params.action);
        if (action != null && now > action) {
          usable = false;
        } else if (action != null && now < action) {
          if (action > total) usable = false;
          else pending = true;
        }
        continue;
      }
      // гибель бойца от **этой же** карты («Холодный расчёт»: «если она погибает от этого эффекта — получите
      // действие»): проверяется по остатку здоровья группы и урону, который карта ей наносит
      if (String(fact?.fact) === 'DEATH') {
        const params = fact.params ?? {};
        if (!(gene('lost', 1) > 0) || !deathPromised(state, playerId, ownCard, params)) {
          usable = false;
        }
        continue;
      }
      if (String(fact?.fact) !== 'COMBAT') {
        kept.push(bindRefs(fact));
        continue;
      }
      const params = fact.params ?? {};
      // `COMBAT { player: 'opponent' }, var: 'enemy'` — это не свойство боя, а **чья рука**: в дуэли
      // соперник один, и его рука видна по размеру. Без этой подстановки факт вырезался (боя ещё нет),
      // переменная терялась, и условия на чужую руку не срабатывали никогда — «Немой приговор» (рука ≤2 →
      // 4 урона герою) стоил одинаково при руке 1 и 5
      if (
        fact.var != null &&
        String(params.player ?? '') === 'opponent' &&
        Object.keys(params).length === 1 &&
        rivals.length === 1
      ) {
        bound[String(fact.var)] = String(rivals[0].id);
        continue;
      }
      // скрытые числа боя: усиление карты и наличие у неё свойств. Читать их вправе только вскрытый бой
      // (границы те же, что у проекции: `reveal | resolve | close`), иначе решает оценка по остатку колоды
      const revealed = ['reveal', 'resolve', 'close'].includes(String(state?.combat?.stage));
      if (open && revealed) {
        kept.push(fact);
        continue;
      }
      if (params.bonus != null && params.bonus !== '') {
        if (!(gene('estimate', 1) > 0)) {
          usable = false;
          continue;
        }
        const side = String(params.bonus);
        let value = null;
        if (side === 'self') value = Math.max(0, num(ownCard?.bonus));
        else if (isOpponent(side)) {
          // `bonusValue` — исход распределения (`counting.js: bonusOutcomes`): весы Анубиса считают обе
          // половины по своим исходам, а не по одному среднему числу
          value =
            bonusValue == null ? expectedBonus(state, playerId) : Math.max(0, num(bonusValue));
        }
        if (value == null || !withinBounds(params, value, bound)) {
          usable = false;
          continue;
        }
        if (fact.var != null) bound[String(fact.var)] = value;
        continue;
      }
      if (params.effects != null && params.effects !== '') {
        if (!(gene('estimate', 1) > 0)) {
          usable = false;
          continue;
        }
        const side = String(params.effects);
        const min = Math.max(1, num(params.min) || 1);
        const share =
          side === 'self'
            ? (ownCard?.rules ?? []).length >= min
              ? 1
              : 0
            : expectedRuleShare(state, playerId, { min });
        if (share < 0.5) {
          usable = false;
          continue;
        }
        if (fact.var != null) bound[String(fact.var)] = min;
        continue;
      }
      if (UNKNOWABLE.some(key => params[key] != null)) {
        usable = false; // чужую карту и исход боя не читаем даже в открытом бою
      } else if (open) {
        kept.push(fact); // бой открыт: участники известны, факт проверится сам
      } else if (fact.var == null) {
        continue; // связывать нечего: без переменной факт ни на что не влияет
      } else {
        const subject = String(params.select ?? params.player ?? '');
        if (subject === 'self' || subject === 'attacker' || subject === 'defender') {
          const ours = ownFightersFor(state, playerId, rule?.card);
          if (ours.length === 0) usable = false;
          else bound[String(fact.var)] = ours;
        } else {
          const foe = params.player != null ? target?.playerId : target?.fighterId;
          if (foe == null) usable = false;
          else bound[String(fact.var)] = params.player != null ? String(foe) : [String(foe)];
        }
      }
    }
    return kept;
  };

  if (!usable) return { ok: false, vars: {}, pending: false };
  const when = strip(rule?.when);
  if (!usable) return { ok: false, vars: {}, pending: false };

  // Ветки «или» разбираем отдельно: неизвестное в одной ветке («победили» до боя) не должно гасить
  // соседнюю известную («цель уже под Ослеплением»). Неизвестную ветку отбрасываем, как ветку без
  // аргументов; если известных не осталось — условие не выполнено. Переменные ветки не текут в соседние.
  const any = [];
  const allBranches = rule?.any ?? [];
  for (const branch of allBranches) {
    const savedBound = { ...bound };
    const savedPending = pending;
    usable = true;
    pending = false;
    const kept = strip(branch);
    const branchUsable = usable;
    const branchPending = pending;
    for (const key of Object.keys(bound)) delete bound[key];
    Object.assign(bound, savedBound);
    usable = true;
    pending = savedPending;
    if (!branchUsable) continue;
    any.push(kept);
    if (branchPending) pending = true;
  }
  if (allBranches.length > 0 && any.length === 0) {
    return { ok: false, vars: {}, pending: false };
  }

  const conditions = { when, any };
  const result = runConditions(state, conditions, { playerId, vars: bound });

  return { ok: result.ok, vars: result.vars, pending: result.ok && pending };
};

/**
 * Владелец бойца по id. Нужен там, где в списке цели смешаны свои и чужие: `FIGHTERS { withinOf }`
 * отдаёт всех, кто стоит в радиусе, не спрашивая сторону.
 */
const ownerOf = (state, fighterId) =>
  (state?.players ?? []).find(player =>
    (player.fighters ?? []).some(fighter => String(fighter.id) === String(fighterId)),
  );

/**
 * Урон или лечение списку бойцов. Сторона считается по владельцу каждого бойца, а не по тегу
 * переменной целиком: «Сжечь всех дотла» бьёт и своих, и чужих, и цена своей части не должна
 * прятаться за пользой чужой. Своему урон — цена, чужому — польза, лечение — наоборот.
 *
 * Цена **своего** урона ограничена остатком здоровья: духу с 1 hp от двух урона достаётся один, второй
 * сгорает впустую. Без этого «Сжечь всех дотла» при полной свите выглядела убыточной (каждый свой дух —
 * 2 в минус, хотя он живёт единицей).
 */
const listHealthWorth = (state, playerId, resolved) => {
  const delta = healthDelta(resolved);
  const ids = Array.isArray(resolved?.fighterIds) ? resolved.fighterIds : null;
  if (!delta || !ids?.length) return null;

  // модель урона (M5): единица урона стоит `damageHp`, снятие бойца — ещё `damageKill`.
  // Урон сверх остатка hp не платится: духу с 1 hp второй урон ничего не добавляет
  const damageHp = Math.max(0, heroGene(state, playerId, 'damageHp', 2));
  const damageKill = Math.max(0, heroGene(state, playerId, 'damageKill', 0));

  let value = 0;
  let cost = 0;
  for (const entry of ids) {
    const id = entry != null && typeof entry === 'object' ? (entry.fighterId ?? entry.id) : entry;
    if (id == null) continue;
    const owner = ownerOf(state, id);
    const mine = owner == null || String(owner.id) === String(playerId);
    const fighter = (owner?.fighters ?? []).find(entry2 => String(entry2.id) === String(id));
    const hp = Number(fighter?.currentHp) || 0;
    const maxHp = Number(fighter?.hp) || hp;
    if (mine) {
      if (delta > 0) {
        // лечение сверх недостающего здоровья сгорает: выбрать его нельзя, а лечить полного — трата карты
        value += Math.max(0, Math.min(delta, maxHp - hp));
      } else {
        cost += hp > 0 ? Math.min(Math.abs(delta), hp) : Math.abs(delta);
      }
    } else if (delta < 0) {
      const effective = hp > 0 ? Math.min(Math.abs(delta), hp) : Math.abs(delta);
      value += damageHp * effective;
      if (hp > 0 && Math.abs(delta) >= hp) value += damageKill;
    } else {
      cost += delta;
    }
  }

  return { value, cost };
};

/** Остаток здоровья бойца по id (0 — боец неизвестен: тогда цена урона считается «как написано»). */
const fighterHpOf = (owner, fighterId) =>
  (owner?.fighters ?? []).find(fighter => String(fighter.id) === String(fighterId))?.currentHp ?? 0;

/**
 * Сторона переменной `$picked` для правила, у которого нет `PICKED { is }`: цель приходит из окна,
 * открытого правилом эффекта. Сторону берём у факта, связавшего переменную (`FIGHTERS { side: 'self' }` —
 * свои), а по умолчанию считаем чужой: окна «выберите бойца противника» — обычное дело, «выберите своего»
 * пишут явно.
 */
const pickedSideGuess = (card, varName) => {
  for (const rule of card?.rules ?? []) {
    if (String(rule?.moment) !== 'effect') continue;
    for (const step of rule.then ?? []) {
      if (String(step.action) !== 'SET_TARGETING') continue;
      const refs = (Array.isArray(step.candidates) ? step.candidates : [step.candidates]).map(
        String,
      );
      if (!refs.includes(`$${varName}`)) continue;
      const fact = (rule.when ?? []).find(entry => String(entry?.var) === varName);
      const side = String(fact?.params?.side ?? '');
      if (side === 'self' || side === 'teammate') return side;
      return 'opponent';
    }
  }

  return 'opponent';
};

/**
 * Чужие бойцы, которые могут оказаться на маршруте шага: стоят в пределах бюджета от своих бойцов.
 * Маршрута в момент оценки ещё нет, поэтому оценка берёт **возможных** — этого хватает, чтобы карта не
 * выглядела пустой там, где враги рядом.
 */
const routeFoes = (action, state, playerId, card) => {
  if (String(action?.action) !== 'SET_MOVEMENT') return [];
  const budget = Math.max(1, num(action.budget) || 1);
  const mine = (
    (state?.players ?? []).find(player => String(player.id) === String(playerId))?.fighters ?? []
  ).filter(
    fighter =>
      (Number(fighter.currentHp) || 0) > 0 &&
      fighter.currentPosition != null &&
      fighterMatchesCard(fighter, card ?? {}),
  );
  if (mine.length === 0) return [];

  let best = [];
  for (const fighter of mine) {
    const distances = cellDistances(state, fighter.currentPosition);
    const found = [];
    for (const player of enemyPlayersOf(state, playerId)) {
      for (const foe of player.fighters ?? []) {
        if (foe.currentPosition == null || (Number(foe.currentHp) || 0) <= 0) continue;
        const distance = distances.get(String(foe.currentPosition));
        if (distance != null && distance > 0 && distance <= budget) found.push(foe);
      }
    }
    if (found.length > best.length) best = found;
  }

  return best;
};

/**
 * Урон **на проходе** (`.docs/bot-strategies.md`, «Метель»): «каждый, через кого она прошла, получает 2
 * урона». Один враг уже оплачен в `actionWorth` (по пункту за пункт урона), здесь — добавка за второго
 * и третьего; больше двух не считаем, чтобы не оценивать карту по всей доске.
 */
const movementPassWorth = (action, state, playerId, card) => {
  const damage = num(action?.damageOnPass);
  if (!(damage > 0)) return 0;
  const most = routeFoes(action, state, playerId, card).length;

  return Math.max(0, Math.min(2, most) - 1) * damage;
};

/** Цена статуса на проходе для одного чужого бойца: ослепление режет дальность, заморозка — шаг. */
export const passStatusWorth = (status, foe) => {
  if (status === 'frozen') return 1.5;
  const range = Number(foe?.attackRange) || 1;
  return 0.3 + Math.min(2, Math.max(0, range - 1));
};

/**
 * **Статус на проходе** (карта со `statusOnPass` — статус всем, через кого прошёл боец): маршрута нет,
 * поэтому берутся враги в пределах бюджета, и каждый считается тем, что он теряет. Ослепление режет
 * дальность до 1, поэтому дальник стоит дорого, ближник — почти ничего.
 */
const movementStatusWorth = (action, state, playerId, card) => {
  const status = String(action?.statusOnPass?.status ?? '');
  if (status === '') return 0;
  const foes = routeFoes(action, state, playerId, card);
  if (foes.length === 0) return 0;

  let value = 0;
  for (const foe of foes) {
    value += passStatusWorth(status, foe);
  }

  // статус на проходе — тот же вход в связку, что и точечная слепота: продолжение лежит в руке
  if (status === 'blinded') {
    value += Math.min(2, BLIND_SETUP * blindFollowUps(handIdsOf(state, playerId)));
  }

  // потолок растёт с числом пройденных: «ослепить троих одним проходом» — три чужих хода, а не один.
  // Прежние 2 уравнивали одного дальника и всю свиту (m01226)
  return Math.min(2 * Math.max(1, foes.length), value);
};

/**
 * Шаги правила `picked` с подставленными переменными: числа свойства приходят из его собственных
 * условий — так же, как у правил `effect` (`effectWorth`). Без подстановки `damage: '$n'` («Зал суда»:
 * урон равен числу карт эффектов в сбросе) читался нулём, и карта обещала 1 урон вместо числа.
 * Сторону по-прежнему выводит исходный шаг: в подставленном вместо `$переменной` уже стоит id бойца.
 */
/**
 * Условия `picked`-правила, не зависящие от выбранной цели. Нужны картам вроде «Зелёных очков»:
 * без проверки `pickedWorth` обещал бы урон даже без соседа. Проверяем только простые `FIGHTERS`
 * без переменных: остальные условия до выбора цели не доказать, их не трогаем и оставляем правило
 * активным.
 */
const pickedRuleFeasible = (rule, engine) => {
  if (engine?.state == null) return true;
  const withoutPicked = facts => (facts ?? []).filter(fact => String(fact?.fact) !== 'PICKED');
  const when = withoutPicked(rule?.when);
  const any = (rule?.any ?? []).map(withoutPicked);
  const facts = [...when, ...any.flat()];
  if (facts.length === 0) return true;
  if (any.some(branch => branch.length === 0)) return true;
  if (facts.some(fact => String(fact?.fact) !== 'FIGHTERS')) return true;
  if (facts.some(fact => JSON.stringify(fact ?? {}).includes('$'))) return true;
  try {
    return Boolean(
      runConditions(engine.state, { when, any }, { playerId: engine.playerId }).ok,
    );
  } catch {
    return true;
  }
};

const pickedSteps = (rule, engine) => {
  const steps = rule.then ?? [];
  if (engine?.state == null) return steps;

  // условия, которые до выбора не проверить: отметки окна (`PICKED`) ещё нет, а `$picked` в теле факта
  // ссылается на неё же. Остальные связывают числа свойства: `CARDS { count: true }` → `$n`
  const when = (rule?.when ?? []).filter(
    fact => String(fact?.fact) !== 'PICKED' && !JSON.stringify(fact ?? {}).includes('$picked'),
  );

  let vars = {};
  try {
    vars = runConditions(engine.state, { when }, { playerId: engine.playerId }).vars ?? {};
  } catch {
    return steps;
  }

  return steps.map(step =>
    // поле за полем: `fighterIds: '$picked'` до выбора не разрешается (отметки ещё нет), а число из
    // условий (`damage: '$n'`) разрешается, и без него свойство читалось бы нулём
    Object.fromEntries(
      Object.entries(step).map(([key, value]) => {
        try {
          return [key, resolveVars(value, vars)];
        } catch {
          return [key, value];
        }
      }),
    ),
  );
};

/**
 * **Ветка `picked`** (`.docs/bot-strategies.md`, «Ветка picked: урон, толчок, выбор варианта»). У эффектной
 * карты польза часто живёт не в правиле `effect` (оно только открывает окно), а в правилах `picked`:
 * «Ожог» (2 урона и толчок), «Три обещания» (лечение, добор или шаг с лавой), «Распутье». Обещание
 * видело у них ноль, хотя карта без этих правил не играется. Берётся **лучший** вариант: карту играют
 * ради него, а какой из вариантов выбрать, решает то же окно.
 */
const pickedWorth = (card, context, engine = null) => {
  let best = { value: 0, cost: 0 };
  const gainOf = worth => Number(worth?.value) - Number(worth?.cost);

  const ids = new Set();
  for (const rule of card?.rules ?? []) {
    if (String(rule?.moment) !== 'picked') continue;
    for (const id of pickedOptions(rule)) ids.add(id);
  }
  for (const id of ids) {
    const worth = optionWorth(card, id, context);
    if (gainOf(worth) > gainOf(best)) best = worth;
  }
  // правила `picked` без `is`: цель выбрана окном, сторона переменной — из факта, открывшего окно
  for (const rule of card?.rules ?? []) {
    if (String(rule?.moment) !== 'picked') continue;
    if (pickedOptions(rule).length > 0) continue;
    if (!pickedRuleFeasible(rule, engine)) continue;
    const sides = varSides(rule);
    for (const fact of rule.when ?? []) {
      const name = String(fact?.var ?? '');
      if (name === '' || sides[name] != null) continue;
      sides[name] = pickedSideGuess(card, name);
    }
    const steps = pickedSteps(rule, engine);
    const worth = { value: 0, cost: 0 };
    steps.forEach((resolved, index) => {
      const part = actionWorth(rule.then[index], sides, resolved, context);
      worth.value += part.value ?? 0;
      worth.cost += part.cost ?? 0;
    });
    if (gainOf(worth) > gainOf(best)) best = worth;
  }

  return best;
};

/**
 * Польза **эффектной** карты в этой позиции: сколько она сделает, если сыграть её сейчас.
 *
 * Ценность считается по правилам момента `effect` (сама карта, не бой): условия проверяет движок теми
 * же фактами, что и в партии, а результат оценивается той же шкалой, что варианты свойств (`listWorth`).
 * Сверх этого — лучший вариант ветки `picked` (`pickedWorth`): польза, ради которой карту и играют.
 *
 * `fires` — сколько правил карты выполнилось **сейчас**, по всем её моментам: это ответ на вопрос
 * «сработает ли свойство вообще». Эффектная карта, у которой `fires === 0`, не сделает ничего:
 * правила момента `effect` не выполняются, а `picked`/`duringCombat` без эффекта не наступают.
 * `known` — есть ли что проверять: карту без правил не наказываем, иначе новая механика в контенте
 * молча выпадала бы из игры.
 */
export const effectWorth = (card, state, playerId, { target = null, context = null } = {}) => {
  const cardRules = card?.rules ?? [];
  // контекст считается на решение и передаётся снаружи (`bot/play/decide.js`): зовётся это на каждую
  // карту каждого перечисления, а обход игроков в поиске недешёв
  let economy = context ?? handContext(state, playerId);
  // толщина стены нужна только карте, которая сквозь неё ходит: остальным лишний обход не платим
  if (economy?.wall == null && walksThroughEnemies(card)) {
    const wall = passWall(state, playerId);
    if (wall > 0) economy = { ...economy, wall };
  }
  let value = 0;
  let cost = 0;
  let fires = 0;
  // правила момента `effect` сработали — значит окно и ветка `picked` наступят
  let windows = 0;
  // по правилам: какие механики карты в этой позиции срабатывают, а какие молчат (счёт в `bot/play/metrics.js`)
  const ruleFires = [];

  for (const rule of cardRules) {
    // связывание переменных смотрит на карту целиком: правило карты «мои бойцы» проверяется по ней
    const checked = conditionsFor({ ...rule, card }, state, playerId, { target });
    // боевые моменты при объявлении ещё не наступили: `null` — «тут не считаем», а не «не сработало»
    ruleFires.push(String(rule?.moment) === 'effect' ? checked.ok : null);
    if (!checked.ok) continue;
    fires += 1;
    if (String(rule?.moment) !== 'effect') continue;
    windows += 1;

    const sides = varSides(rule);
    for (const action of rule.then ?? []) {
      let resolved = null;
      try {
        resolved = resolveVars({ ...action }, checked.vars);
      } catch {
        continue; // переменная правила пришла не из условий — обещать нечего
      }
      const worth =
        action.action === 'SET_HEALTH'
          ? (listHealthWorth(state, playerId, resolved) ??
            actionWorth(action, sides, resolved, economy))
          : actionWorth(action, sides, resolved, economy);
      value += worth.value ?? 0;
      cost += worth.cost ?? 0;
      // урон на проходе: сколько врагов может оказаться на маршруте (`movementPassWorth`)
      value += gene('pass', 1) > 0 ? movementPassWorth(action, state, playerId, card) : 0;
      // статус на проходе: то же, но по тому, что каждый потеряет (`movementStatusWorth`)
      value += gene('pass', 1) > 0 ? movementStatusWorth(action, state, playerId, card) : 0;
    }
  }
  if (windows > 0 && gene('picked', 1) > 0) {
    const picked = pickedWorth(card, economy, { state, playerId });
    value += picked.value ?? 0;
    cost += picked.cost ?? 0;
  }
  // соперник может отменить свойство (`cancelRiskOf`): обещание стоит меньше на вероятность отмены.
  // В атаке это уже учтено (`attackWeight`), здесь — для эффектов и умений. Риск приходит **из контекста**
  // (`decide.js` кладёт его в `handContext`): без этого здесь стоял `gene('cancel', 0)`, у которого дефолт
  // 0, — и скидка не работала никогда, пока не выставят переменную среды (§87)
  const cancelRisk = Math.max(0, Math.min(1, Number(context?.cancelRisk) || 0));
  if (cancelRisk > 0) value *= Math.max(0, 1 - cancelRisk);

  return { value, cost, fires, known: cardRules.length > 0, ruleFires };
};

/**
 * Потенциал карты: чего стоит правило, условие которого **сейчас не выполнено**, если оно выполнится
 * позже. В цену розыгрыша не входит — сейчас карта ничего не сделает; это цена **держать её в руке**,
 * чтобы карта-комбинация не уходила первой при сбросе (правило владельца: копить свойства и подстраивать
 * условия).
 *
 * Считается как ценность действий правила «при выполненном условии» × близость условия. Близость —
 * по самому трудному из условий: рука против порога, дистанция до «рядом», область героя; незнакомое
 * условие — 0,3. Потолок — половина: будущее дешевле готового.
 */
const POTENTIAL_DISCOUNT = 0.5;

/** Близость одного условия к выполнению: 1 — выполнится следующим действием, 0 — далеко. */
const factCloseness = (fact, state, playerId, economy) => {
  const params = fact?.params ?? {};
  const name = String(fact?.fact ?? '');
  if (name === 'HAND') {
    const enemy = String(params.of ?? '') === '$enemy';
    const size = enemy ? Number(economy.rivalHand) || 0 : Number(economy.hand) || 0;
    const min = num(params.min);
    const max = num(params.max);
    if (min > 0) return size >= min ? 1 : Math.max(0, size / min);
    if (max > 0) return size <= max ? 1 : Math.max(0, max / Math.max(1, size));
    return 0.5;
  }
  if (name === 'FIGHTERS') {
    const mine =
      (state?.players ?? []).find(player => String(player.id) === String(playerId))?.fighters ?? [];
    const live = mine.filter(
      fighter => (Number(fighter.currentHp) || 0) > 0 && fighter.currentPosition != null,
    );
    if (params.adjacentTo != null) {
      const target = (state?.players ?? [])
        .flatMap(player => player.fighters ?? [])
        .find(
          fighter =>
            String(fighter.id) === String(params.adjacentTo) ||
            String(fighter.group ?? '') === String(params.adjacentTo),
        );
      if (target?.currentPosition == null || live.length === 0) return 0.2;
      const best = Math.min(
        ...live.map(fighter => distanceBetween(state, fighter.currentPosition, target.currentPosition)),
      );
      return best <= 1 ? 1 : best === 2 ? 0.6 : best === 3 ? 0.3 : 0.1;
    }
    if (params.areaOf != null) {
      const area = new Set(heroAreaCells(state, playerId).map(String));
      if (area.size === 0) return 0.2;
      if (live.some(fighter => area.has(String(fighter.currentPosition)))) return 1;
      const best = Math.min(
        ...live.flatMap(fighter =>
          [...area].map(cell => distanceBetween(state, fighter.currentPosition, Number(cell))),
        ),
      );
      return best <= 1 ? 0.7 : best === 2 ? 0.4 : 0.2;
    }
    return 0.3;
  }
  if (name === 'COMBAT') return 0.2;
  return 0.3;
};

/** Близость условия правила: все `when` — минимум, группы `any` — «хотя бы одна». */
const ruleCloseness = (rule, state, playerId, economy) => {
  const all = (rule?.when ?? []).map(fact => factCloseness(fact, state, playerId, economy));
  for (const group of rule?.any ?? []) {
    const facts = Array.isArray(group) ? group : [group];
    all.push(Math.max(...facts.map(fact => factCloseness(fact, state, playerId, economy))));
  }
  return all.length === 0 ? 0 : Math.min(...all);
};

/** Потенциал карты; `context` — уже посчитанный `handContext` (зовётся на каждую карту сброса). */
export const cardPotential = (card, state, playerId, { context = null } = {}) => {
  const economy = context ?? handContext(state, playerId);
  let total = 0;
  for (const rule of card?.rules ?? []) {
    const checked = conditionsFor({ ...rule, card }, state, playerId, {});
    if (checked.ok) continue;
    const closeness = ruleCloseness(rule, state, playerId, economy);
    if (closeness <= 0) continue;
    let worth = 0;
    for (const action of rule.then ?? []) {
      let resolved = action;
      try {
        resolved = resolveVars({ ...action }, checked.vars ?? {});
      } catch {
        resolved = action;
      }
      worth += Math.max(0, num(actionWorth(action, varSides(rule), resolved, economy)?.value));
    }
    total += worth * closeness;
  }
  return total * POTENTIAL_DISCOUNT;
};

/**
 * Обещание карты: что её собственные правила добавляют к напечатанному числу **в этой позиции**.
 *
 * Условия проверяет сам движок (`runConditions`), а не пересказ текста карты: «Погребальный звон»
 * (4) становится 6, потому что его правило на `movedThisTurn` выполнено. До объявления боя факты
 * `COMBAT` проверить нечем, поэтому участники (`player`, `select`) подставляются целью, которую
 * политика выбрала заранее, — и только если бой ещё не открыт. Свойства, которых до расчёта не
 * существует (`winner`, `bonus`, `effects`), правило отменяют: обещать победу нельзя, а усиление чужой
 * карты бот не подглядывает — проекция отдаёт её владельцу карты, а не защитнику (§13). Исключение —
 * **оценка по остатку колоды** (`conditionsFor`): усиление и свойства чужой карты берутся средним по
 * невышедшим картам, поэтому весы Анубиса получают цену (`BOT_GENE_ESTIMATE=0` выключает).
 *
 * Возвращает `{ strength, worth, deferred }`: `strength` — **эффективное число** карты (замена `value`,
 * а не добавка к ней), `worth` — прочая польза в единицах этого модуля (сброс чужой карты, добор,
 * лечение), `deferred` — обещание, которое наступит **позже** в этом же ходу (номер действия ещё не
 * тот, `AP { action }`): объявить карту сейчас — потерять его (`policy.js: attackWeight`).
 */
export const cardPromise = (
  card,
  state,
  playerId,
  { target = null, open = false, context = null } = {},
) => {
  const nextAttack =
    String(state?.turn?.playerId ?? '') === String(playerId) &&
    ['attack', 'hybrid'].includes(String(card?.type))
      ? Math.max(0, Number(state?.turn?.bonus?.attack) || 0)
      : 0;
  let strength = attackStrength(card) + nextAttack;
  let worth = 0;
  let deferred = 0;
  let windows = 0;
  const economy = context ?? handContext(state, playerId);

  /**
   * Исходы скрытого усиления: если правило сравнивает **чужое** усиление (весы Анубиса), оно проверяется
   * для каждого возможного усиления из остатка колоды, а ценности взвешиваются вероятностями
   * (`counting.js: bonusOutcomes`). Иначе один исход — «усиление неизвестно, оценка не нужна».
   */
  const outcomesOf = rule => {
    if (!(gene('scales', 1) > 0)) return [{ chance: 1, bonus: null }];
    const estimated = (rule?.when ?? []).some(
      fact => String(fact?.fact) === 'COMBAT' && estimatedBonusSide(fact?.params) === 'opponent',
    );

    return estimated ? bonusOutcomes(state, playerId) : [{ chance: 1, bonus: null }];
  };

  /** Обещание одного правила при заданном усилении чужой карты: `null` — правило не срабатывает. */
  const ruleValue = (rule, bonus) => {
    const checked = conditionsFor({ ...rule, card }, state, playerId, {
      target,
      open,
      bonusValue: bonus,
    });
    if (!checked.ok) return null;

    const sides = varSides(rule);
    let ruleWorth = 0;
    let ruleTo = 0;
    let rulePlus = 0;
    for (const action of rule.then ?? []) {
      let resolved = null;
      try {
        resolved = resolveVars({ ...action }, checked.vars);
      } catch {
        continue; // переменная правила пришла не из условий — обещать нечего
      }

      const side = sideOf(action, sides); // сторону считает исходное действие: в `$переменная` уже id
      const to = num(resolved.to);
      if (resolved.action === 'SET_COMBAT' && resolved.op === 'value' && !isOpponent(side)) {
        // «значение становится N» — замена числа; «значение +3» — прибавка к нему («Пепельная стая»
        // считает силу по числу духов: без ветки `delta` карта обещала 2 вместо 5)
        const delta = num(resolved.delta);
        if (to > 0) ruleTo = Math.max(ruleTo, to);
        else if (delta !== 0) rulePlus += delta;
        continue;
      }
      if (resolved.action === 'SET_HEALTH' && isOpponent(side) && healthDelta(resolved) < 0) {
        rulePlus += Math.abs(healthDelta(resolved));
        continue;
      }
      // сторону считает исходное действие: в подставленном `$переменная` уже стоит id игрока
      ruleWorth += actionWorth(action, sides, resolved, economy).value ?? 0;
    }

    return { worth: ruleWorth, to: ruleTo, plus: rulePlus, pending: checked.pending };
  };

  for (const rule of card?.rules ?? []) {
    if (!PROMISE_MOMENTS.has(String(rule?.moment))) continue;

    let ruleWorth = 0;
    let ruleTo = 0;
    let rulePlus = 0;
    let waiting = 0;
    let fired = false;
    for (const outcome of outcomesOf(rule)) {
      // `bonusOutcomes` отдаёт распределение `{ value, chance }`: `value` — усиление чужой карты
      const part = ruleValue(rule, outcome.bonus ?? outcome.value ?? null);
      if (part == null) continue;
      fired = true;
      if (part.pending) {
        // окно номера действия ещё не наступило: это обещание **следующего** действия, а не этого
        waiting += outcome.chance * part.worth;
        continue;
      }
      ruleWorth += outcome.chance * part.worth;
      ruleTo += outcome.chance * part.to;
      rulePlus += outcome.chance * part.plus;
    }
    if (!fired) continue;

    if (
      (rule.then ?? []).some(
        action => String(action?.action) === 'SET_TARGETING' && String(action?.op) === 'open',
      )
    ) {
      windows += 1;
    }
    deferred += waiting;
    if (ruleTo > 0) strength = Math.max(strength, ruleTo);
    strength += rulePlus;
    worth += ruleWorth;
  }

  // Окно выбора на карте боя: его ветка `picked` — такая же польза карты, как у эффектной
  // («Пирожочек» берёт две карты из трёх). Без этого боевое обещание видело только 4/2.
  if (windows > 0 && gene('picked', 1) > 0) {
    const picked = pickedWorth(card, economy, { state, playerId });
    worth += picked.value ?? 0;
  }

  return { strength, worth, deferred };
};

/**
 * Метки карты: по ним видно, что сброс карты кормит ресурс героя (осколок Снежной королевы).
 */
export const cardTags = card => new Set((card?.tags ?? []).map(String));

/**
 * Стихии, которые читают правила карт в руке: «Три обещания» кладут лёд, «Пепельный ветер» ищет лаву.
 * Политике это подсказка, куда перепозиционироваться, чтобы карта сработала, — движок такого совета
 * не даёт, а игрок-человек видит связку «карта в руке ↔ земля под ногами» сразу (запрос владельца, m01705).
 */
export const handTerrains = cards => {
  const terrains = new Set();
  const scan = value => {
    if (value == null || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      value.forEach(scan);
      return;
    }
    for (const [key, entry] of Object.entries(value)) {
      if (key === 'terrain') {
        for (const terrain of [entry].flat(2)) {
          if (typeof terrain === 'string' || typeof terrain === 'number')
            terrains.add(String(terrain));
        }
        continue;
      }
      scan(entry);
    }
  };
  for (const card of cards ?? []) scan(card?.rules ?? []);

  return terrains;
};
