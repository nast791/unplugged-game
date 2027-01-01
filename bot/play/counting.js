import { heroes } from '../../server/content/index.js';
import { cancelCardIds, cardById, cardTypeById } from './pool.js';
import { capabilitiesOf } from './capabilities.js';
import { enemyPlayersOf } from './teams.js';

/**
 * Подсчёт карт: что бот ещё **не видел** у соперника. Список колоды героя открыт, открыты и сброс
 * с уничтоженными, поэтому остаток считается вычитанием: полная колода минус сброс и уничтоженные
 * минус карты боя, чья личность уже открыта (после вскрытия — обе, иначе своя). Чужой руки бот при этом не видит: он знает только её
 * **размер** (это открыто и живому игроку) и то, из чего она могла быть набрана.
 *
 * Зачем: без честного остатка не бывает ни оценки угрозы («какое число атаки у него ещё может быть»),
 * ни детерминизации для поиска (руку соперника надо сэмплировать из остатка, а не из всей колоды).
 *
 * Тождество остатка (проверяется тестом):
 * `cards === handSize + deckSize + hiddenInPlay` — остаток это в точности неопознанные карты: чужая
 * рука, нераскрытая часть колоды и закрытые карты боя. Вскрытие колоды остаток не меняет: показанная
 * карта всё ещё лежит в колоде, поэтому она входит и в остаток, и в `deckSize`.
 */
const types = cardTypeById();

/** Число карты по id: у карт в остатке есть только id, поэтому реестр чисел собирается один раз. */
const valueById = new Map(
  Object.values(heroes).flatMap(hero =>
    (hero?.cards ?? []).map(card => [card.id, Math.max(0, Number(card.value) || 0)]),
  ),
);

/** Усиление карты по id — второй реестр: сравнение весов Анубиса идёт по усилению, а не по числу. */
const bonusById = new Map(
  Object.values(heroes).flatMap(hero =>
    (hero?.cards ?? []).map(card => [card.id, Math.max(0, Number(card.bonus) || 0)]),
  ),
);

/** Полный список колоды героя с копиями: `ifrit_02` ×3 → три записи. */
const deckList = heroId =>
  (heroes[heroId]?.cards ?? []).flatMap(card =>
    Array.from({ length: Math.max(1, Number(card.quantity) || 1) }, () => card.id),
  );

/** id карты без номера копии: в зонах карта лежит с `id` = id карты и отдельным `instanceId`. */
const cardIdOf = card => String(card?.id ?? card?.cardId ?? '');

/**
 * Карты боя: чью личность зритель уже видит и сколько карт владельца лежит в игре закрытыми. Границы
 * те же, что у проекции (`server/party.js: projectCombat`): до вскрытия карту видит только владелец.
 */
const combatKnowledge = (state, viewerId, ownerId) => {
  const combat = state.combat;
  const revealed = ['reveal', 'resolve', 'close'].includes(combat?.stage);
  const mine = String(ownerId) === String(viewerId);
  const seen = [];
  let hidden = 0;

  for (const [card, cardOwner] of [
    [combat?.attackCard, combat?.attackerPlayerId],
    [combat?.defenseCard, combat?.defenderPlayerId],
  ]) {
    if (!card || String(cardOwner) !== String(ownerId)) continue;
    if (revealed || mine) seen.push(card);
    else hidden += 1;
  }

  return { seen, hidden };
};

/**
 * Кэш остатка (§48): за одно решение `unseenOf` зовётся на каждой итерации поиска и в каждом мире
 * (`bot/play/search.js: worldFactory`), а сам остаток между этими вызовами не меняется — меняется только
 * **состояние**, то есть новые объекты зон. Поэтому запись ищется по **тождеству объектов** (владелец,
 * сброс, рука, колода, карты боя): форк движка даёт новые массивы, а внутри одной точки решения они те же.
 * Массив на карту состояния ограничен: как только объект владельца сменился, старая запись уходит.
 */
const unseenCache = new WeakMap();

/** Переключатель кэша остатка для замера вклада (§48): `BOT_CACHE_UNSEEN=0` считает как раньше. */
const unseenCacheOn = () =>
  (typeof process === 'undefined' ? {} : (process.env ?? {})).BOT_CACHE_UNSEEN !== '0';

const sameEntry = (entry, owner, state, viewerId) =>
  entry.owner === owner &&
  entry.discard === owner?.discard?.cards &&
  entry.destroyed === owner?.destroyed?.cards &&
  entry.hand === owner?.hand?.cards &&
  entry.deck === owner?.deck?.cards &&
  entry.attack === state.combat?.attackCard &&
  entry.defense === state.combat?.defenseCard &&
  entry.stage === state.combat?.stage &&
  String(entry.viewer) === String(viewerId);

/** Остаток невиданных карт героя: `Map` id карты → сколько копий ещё может быть у соперника. */
export const unseenOf = (state, heroId, viewerId) => {
  const owner = (state.players ?? []).find(player => String(player.heroId) === String(heroId));

  const cacheable = unseenCacheOn();
  let entries = null;
  if (cacheable) {
    entries = unseenCache.get(state);
    if (entries != null) {
      for (const entry of entries) {
        if (entry.heroId === heroId && sameEntry(entry, owner, state, viewerId)) return entry.value;
      }
    } else {
      entries = [];
      unseenCache.set(state, entries);
    }
    if (entries.length > 8) entries.length = 0;
  }

  const pooled = new Map();
  for (const cardId of deckList(heroId)) pooled.set(cardId, (pooled.get(cardId) ?? 0) + 1);

  const forget = cardId => {
    const rest = (pooled.get(cardId) ?? 0) - 1;
    if (rest > 0) pooled.set(cardId, rest);
    else pooled.delete(cardId);
  };

  // сброс и уничтоженные открыты всем: то, что уже ушло из колоды, из остатка уходит
  for (const card of owner?.discard?.cards ?? []) forget(cardIdOf(card));
  for (const card of owner?.destroyed?.cards ?? []) forget(cardIdOf(card));

  const knowledge =
    owner == null ? { seen: [], hidden: 0 } : combatKnowledge(state, viewerId, owner.id);
  for (const card of knowledge.seen) forget(cardIdOf(card));

  const cards = [...pooled.values()].reduce((sum, count) => sum + count, 0);
  const value = {
    heroId,
    playerId: owner?.id == null ? null : String(owner.id),
    pooled,
    cards,
    handSize: (owner?.hand?.cards ?? []).length,
    deckSize: (owner?.deck?.cards ?? []).length,
    hiddenInPlay: knowledge.hidden,
  };
  entries?.push({
    heroId,
    owner,
    discard: owner?.discard?.cards,
    destroyed: owner?.destroyed?.cards,
    hand: owner?.hand?.cards,
    deck: owner?.deck?.cards,
    attack: state.combat?.attackCard,
    defense: state.combat?.defenseCard,
    stage: state.combat?.stage,
    viewer: viewerId,
    value,
  });
  return value;
};

/** Сводка по соперникам: их остатки и размеры зон. */
export const remainingOf = (state, playerId) => {
  const opponents = enemyPlayersOf(state, playerId).map(player => ({
    player,
    unseen: unseenOf(state, player.heroId, playerId),
  }));

  return {
    opponents,
    unseen: opponents.reduce((sum, entry) => sum + entry.unseen.cards, 0),
    handSize: opponents.reduce((sum, entry) => sum + entry.unseen.handSize, 0),
    deckSize: opponents.reduce((sum, entry) => sum + entry.unseen.deckSize, 0),
  };
};

/**
 * Ожидаемое число объявленной карты атаки: среднее по картам атаки, которые у соперника ещё **могут**
 * быть. Нужно там, где число скрыто: защитник не видит объявленную карту до вскрытия (`projectCombat`
 * отдаёт её только владельцу), поэтому он решает по остатку колоды — как живой игрок, который помнит,
 * что уже вышло. Скрытая объявленная карта тоже лежит в остатке, поэтому в среднее она входит.
 */
export const expectedAttack = (state, playerId) => {
  let total = 0;
  let count = 0;

  for (const { unseen } of remainingOf(state, playerId).opponents) {
    for (const [cardId, copies] of unseen.pooled) {
      const type = types.get(cardId);
      if (type !== 'attack' && type !== 'hybrid') continue;
      total += copies * (valueById.get(cardId) ?? 0);
      count += copies;
    }
  }

  return count > 0 ? total / count : 0;
};

/** Сколько копий карты ещё может быть у соперников: «осталась ли у него хоть одна отмена». */
export const remainingCount = (state, playerId, cardId) =>
  remainingOf(state, playerId).opponents.reduce(
    (sum, entry) => sum + (entry.unseen.pooled.get(String(cardId)) ?? 0),
    0,
  );

/** Число сочетаний `total` по `picks`; зоны партии малы, поэтому точный счёт без логарифмов. */
const choose = (total, picks) => {
  if (picks < 0 || picks > total) return 0;
  let result = 1;
  for (let index = 1; index <= picks; index += 1) {
    result = (result * (total - picks + index)) / index;
  }
  return result;
};

/**
 * Гипергеометрическая вероятность, что в руке из `handSize` карт окажется **не меньше** `atLeast` нужных
 * из `left` невидимых копий (без возвращения).
 */
export const handAtLeastRisk = (cards, handSize, left, atLeast = 1) => {
  const total = Math.max(0, Number(cards) || 0);
  const hand = Math.max(0, Number(handSize) || 0);
  const worth = Math.max(0, Number(left) || 0);
  const need = Math.max(1, Number(atLeast) || 1);
  if (total <= 0 || hand <= 0 || worth <= 0) return 0;
  if (need > Math.min(hand, worth)) return 0;
  const denominator = choose(total, hand);
  if (!(denominator > 0)) return 0;

  let miss = 0;
  for (let hits = 0; hits < need; hits += 1) {
    miss += choose(worth, hits) * choose(total - worth, hand - hits);
  }

  return Math.max(0, Math.min(1, 1 - miss / denominator));
};

/** Вероятность, что хотя бы одна из `left` невидимых копий попала в руку. */
const handHitRisk = (cards, handSize, left) => handAtLeastRisk(cards, handSize, left, 1);

/**
 * Общая оболочка по соперникам: `leftOf(player, unseen)` — сколько нужных копий у него ещё может быть,
 * `minHand` — с какой руки вопрос имеет смысл. Берётся худший из соперников (максимум риска).
 */
const riskOfOpponents = (state, playerId, { leftOf, minHand }) => {
  let risk = 0;

  for (const { player, unseen } of remainingOf(state, playerId).opponents) {
    if (unseen.handSize < Math.max(1, Number(minHand) || 1)) continue;
    const left = Math.max(0, Number(leftOf(player, unseen)) || 0);
    if (left <= 0) continue;
    risk = Math.max(risk, handHitRisk(unseen.cards, unseen.handSize, left));
  }

  return Math.max(0, Math.min(1, risk));
};

/**
 * **Вероятность, что у соперника в руке есть отмена** (`.docs/bot-strategies.md` п. 5, `.docs/hero-balance.md`
 * §74). Бот не видит чужой руки, но видит её **размер** и точный остаток колоды (`unseenOf`), поэтому
 * вопрос решается подсчётом: сколько карт-отмен ещё не вышло и какова вероятность, что хотя бы одна из них
 * попала в руку из `handSize` карт. Порог `minHand` — 3: в руке из одной-двух карт ответа может не быть по
 * определению, и обещание гасить не за что.
 *
 * Ноль — отмен у него не осталось (или рука меньше порога): тогда обещание карты стоит полной цены.
 */
export const cancelRiskOf = (state, playerId, { minHand = 3 } = {}) =>
  riskOfOpponents(state, playerId, {
    minHand,
    leftOf: (player, unseen) => {
      const ids = cancelCardIds(player.heroId);
      if (ids.size === 0) return 0;
      let left = 0;
      for (const id of ids) left += unseen.pooled.get(id) ?? 0;
      return left;
    },
  });

/**
 * **Вероятность летального удара в его руке**: сколько у соперника ещё не вышло карт атаки (или гибрида),
 * чьего **печатного** числа хватает на остаток моего героя, и какова вероятность, что хотя бы одна из них
 * уже в руке. Это цена **опции**, а не «удар в этот ход»: дальность, позиция и остаток действий не
 * учитываются, условные прибавки карт (`cardPromise`) тоже — как у `cancelRiskOf` и `expectedAttack`.
 *
 * Порог руки — **1**, а не 3: рука из одной карты — это как раз когда удар в ней почти наверняка, и
 * обнулять риск там нельзя. Ноль — у героя нет остатка hp или добивающих карт у соперника не осталось.
 */
export const lethalRiskOf = (state, targetPlayerId, { minHand = 1 } = {}) => {
  const target =
    (state?.players ?? []).find(player => String(player.id) === String(targetPlayerId)) ?? null;
  const hero = (target?.fighters ?? []).find(fighter => String(fighter.type) === 'hero');
  const hp = Math.max(0, Number(hero?.currentHp) || 0);
  if (hp <= 0) return 0;

  return riskOfOpponents(state, String(targetPlayerId), {
    minHand,
    leftOf: (player, unseen) => {
      let left = 0;
      for (const [cardId, copies] of unseen.pooled) {
        const type = types.get(cardId);
        if (type !== 'attack' && type !== 'hybrid') continue;
        if ((valueById.get(cardId) ?? 0) < hp) continue;
        left += copies;
      }
      return left;
    },
  });
};

/**
 * **Атаки из его руки**: по каждому сопернику — среднее число его атакующей карты (`attack` / `hybrid`)
 * по остатку и вероятности «в руке хотя бы i таких карт», i = 1…`atMost` (по умолчанию — `limitActions`
 * героя-цели). Это вход цены «остаться без ответа» (`prices.js: defenseRiskOf`); дальность,
 * позиция и остаток действий не входят, как и у `lethalRiskOf`.
 */
export const attackHandsOf = (state, targetPlayerId, { atMost } = {}) => {
  const target = (state?.players ?? []).find(
    player => String(player.id) === String(targetPlayerId),
  );
  const limit = Math.max(1, Number(atMost ?? target?.limitActions) || 1);
  const hands = [];
  for (const { unseen } of remainingOf(state, targetPlayerId).opponents) {
    let copies = 0;
    let total = 0;
    for (const [cardId, count] of unseen.pooled) {
      const type = types.get(cardId);
      if (type !== 'attack' && type !== 'hybrid') continue;
      copies += count;
      total += count * (valueById.get(cardId) ?? 0);
    }
    if (copies <= 0) continue;

    const chances = [];
    for (let index = 1; index <= limit; index += 1) {
      chances.push(handAtLeastRisk(unseen.cards, unseen.handSize, copies, index));
    }
    if (chances.every(chance => chance <= 0)) continue;
    hands.push({ mean: total / copies, chances });
  }
  return hands;
};

/**
 * Угроза одного соперника: `heroId` ограничивает подсчёт его паком. Ноль — соперник не тот: цены
 * (`bot/play/prices.js`) считают каждую угрозу отдельно, иначе в столе на четырёх максимальный риск
 * одного умножался бы на мощь всех.
 */
const onlyRival = (player, heroId) =>
  heroId == null || String(player?.heroId) === String(heroId);

/**
 * **Вероятность статуса определённого вида** (`frozen`, `blinded`): у них разная потеря, поэтому цена
 * (`bot/play/prices.js`) считает каждый вид отдельно. Источник помечен видом при разборе пака
 * (`capabilities.js: scanRules`).
 */
export const statusRiskOfKind = (
  state,
  targetPlayerId,
  statusId,
  { minHand = 1, heroId = null } = {},
) =>
  riskOfOpponents(state, String(targetPlayerId), {
    minHand,
    leftOf: (player, unseen) => {
      if (!onlyRival(player, heroId)) return 0;
      const sources = capabilitiesOf(String(player?.heroId ?? ''))?.threats?.status?.sources ?? [];
      let left = 0;
      for (const source of sources) {
        if (String(source.status ?? '') !== String(statusId)) continue;
        left += unseen.pooled.get(String(source.id)) ?? 0;
      }
      return left;
    },
  });

/** **Вероятность лечения в его руке**: сколько копий лечащих карт ещё не вышло (цена — `prices.js`). */
export const healRiskOf = (state, targetPlayerId, { minHand = 1, heroId = null } = {}) =>
  riskOfOpponents(state, String(targetPlayerId), {
    minHand,
    leftOf: (player, unseen) => {
      if (!onlyRival(player, heroId)) return 0;
      const sources = capabilitiesOf(String(player?.heroId ?? ''))?.threats?.heal?.sources ?? [];
      let left = 0;
      for (const source of sources) left += unseen.pooled.get(String(source.id)) ?? 0;
      return left;
    },
  });

/** **Вероятность давления на руку**: карты и лимиты, которые наказывают мою широкую руку (цена — `prices.js`). */
export const pressureRiskOf = (state, targetPlayerId, { minHand = 1, heroId = null } = {}) =>
  riskOfOpponents(state, String(targetPlayerId), {
    minHand,
    leftOf: (player, unseen) => {
      if (!onlyRival(player, heroId)) return 0;
      const sources = capabilitiesOf(String(player?.heroId ?? ''))?.threats?.handPressure?.sources ?? [];
      let left = 0;
      for (const source of sources) left += unseen.pooled.get(String(source.id)) ?? 0;
      return left;
    },
  });

/**
 * Ожидаемое **усиление** карты соперника по остатку его колоды — то же, что `expectedAttack` для числа.
 * Нужно весам Анубиса: «Помилование» и «Наказание» различаются сравнением усилений (моё против чужого), а
 * чужая карта до вскрытия неизвестна. Своё усиление известно точно, чужое берётся средним по тем картам
 * атаки и защиты, которые у него ещё могут быть.
 */
export const expectedBonus = (state, playerId) => {
  let total = 0;
  let count = 0;

  for (const { unseen } of remainingOf(state, playerId).opponents) {
    for (const [cardId, copies] of unseen.pooled) {
      const type = types.get(cardId);
      if (type !== 'attack' && type !== 'defense' && type !== 'hybrid') continue;
      total += copies * (bonusById.get(cardId) ?? 0);
      count += copies;
    }
  }

  return count > 0 ? total / count : 0;
};

/**
 * **Распределение** усиления карты соперника по остатку его колоды: `[{ value, chance }]`, где `chance` —
 * доля невышедших карт боя с таким усилением. Нужно весам Анубиса: «Помилование» и «Наказание» —
 * противоположные половины, и их цена зависит от того, какое усиление придёт. По одному среднему числу
 * одна из половин всегда «не срабатывает», а с распределением обе получают свою вероятность.
 */
export const bonusOutcomes = (state, playerId) => {
  const buckets = new Map();
  let total = 0;

  for (const { unseen } of remainingOf(state, playerId).opponents) {
    for (const [cardId, copies] of unseen.pooled) {
      const type = types.get(cardId);
      if (type !== 'attack' && type !== 'defense' && type !== 'hybrid') continue;
      const bonus = bonusById.get(cardId) ?? 0;
      buckets.set(bonus, (buckets.get(bonus) ?? 0) + copies);
      total += copies;
    }
  }

  if (total === 0) return [{ value: 0, chance: 1 }];

  return [...buckets.entries()]
    .map(([value, copies]) => ({ value, chance: copies / total }))
    .sort((left, right) => left.value - right.value);
};

/** Доля невышедших карт боя, у которых есть хотя бы `min` правил: «есть ли что отменять». */
export const expectedRuleShare = (state, playerId, { min = 1 } = {}) => {
  let withRules = 0;
  let count = 0;

  for (const { unseen } of remainingOf(state, playerId).opponents) {
    for (const [cardId, copies] of unseen.pooled) {
      const type = types.get(cardId);
      if (type !== 'attack' && type !== 'defense' && type !== 'hybrid') continue;
      count += copies;
      if ((cardById(cardId)?.rules ?? []).length >= Math.max(1, Number(min) || 1)) {
        withRules += copies;
      }
    }
  }

  return count > 0 ? withRules / count : 0;
};
