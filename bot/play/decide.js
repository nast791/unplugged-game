import { runAction, runUi } from '#shared/publicApi.js';
import { effectiveAttackRange, hasStatus } from '#shared/constants/statuses.js';
import { fighterMatchesCard, hasFighterForCard } from '#shared/helpers/cards.js';
import { roleOf } from './genome.js';
import { threatOf, capabilitiesOf } from './capabilities.js';
import { stateFeatures } from './features.js';
import { enemiesInArea, heroAreaCells } from './features.js';
import { genesOf } from './policy.js';
import { enemyPlayersOf } from './teams.js';
import { bodyValueOf, aliveSiblings, tiedCardsRemaining } from './body.js';
import { nodeAllTerrains, playerFightersPlaced } from '#shared/helpers/placement.js';
import { remainingActions, movementFighterRejection } from '#shared/helpers/turn.js';
import { bonusCardIds } from '#shared/helpers/turn.js';
import {
  windowComplete as targetingComplete,
  windowPicked as targetingPicked,
} from '#shared/helpers/targeting.js';
import { cardIdOf } from './metrics.js';
import {
  cardTags,
  cardPotential,
  cardPromise,
  effectWorth,
  handContext,
  handTerrains,
  optionWorth,
  passStatusWorth,
  pickedCandidateWorth,
} from './cards.js';
import { expectedAttack, cancelRiskOf } from './counting.js';
import { planBudget, turnPlan } from './plan.js';
import { searchAction, searchBudget } from './search.js';
import {
  exposureValue,
  foeRoomValue,
  guardValue,
  nearestFoeHero,
  placementGuardValue,
  rearValue,
  routeBlockValue,
} from './actionFeatures.js';
import { canReturn } from './value.js';
import { resourceOf } from './resources.js';
import { occupiedCellIds } from '#shared/helpers/turn.js';
import {
  assistantImportance,
  cancelCardIds,
  cardById,
  resourceTags,
  terrainAffinity,
} from './pool.js';
import {
  attackWeight,
  attackerWeight,
  BODY_KEY,
  boostWeight,
  cardCostWeight,
  defenseWeight,
  drawWeight,
  banishWeight,
  gene,
  holdWeight,
  KEEP_DEFENSE,
  keepPrice,
  movementWeight,
  optionWeight,
  SWAP_BODY,
  SWAP_HERO,
  swapWeight,
  targetWeight,
  teleportWeight,
  weightsFor,
} from './policy.js';

/**
 * Выбор хода — ядро решений бота, **без серверных зависимостей**: здесь только то, что нужно, чтобы по
 * состоянию и id игрока получить список действий с весами и попросить поиск выбрать из них. Ни `server/`,
 * ни `node:` тут нет, поэтому этот же код работает и в браузере (`bot/play/ai.js` → клиент, режим `vs_ai`),
 * и в прогонах (`bot/play/duel.js`).
 *
 * Границы честности те же, что у живого игрока: список действий собирается по `runUi` (то, что движок
 * показывает клиенту), свои карты бот знает, чужие — только счётом (`bot/play/counting.js`).
 */
export const nextRandom = state => {
  state.value = (Math.imul(state.value, 1103515245) + 12345) >>> 0;
  return state.value / 0x100000000;
};

/** Взвешенный случайный выбор: нужен и прогону партии, и роллаутам поиска (`bot/play/search.js`). */
export const pickWeighted = (rng, options) => {
  // вес 0 — «не предлагаем»: иначе нулевой вариант мог выпасть первым и бот сходил бы в пустоту
  const usable = options.filter(entry => entry.weight > 0);
  const pool = usable.length > 0 ? usable : options;
  const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = nextRandom(rng) * total;
  for (const entry of pool) {
    roll -= entry.weight;
    if (roll <= 0) return entry.action;
  }
  return pool[pool.length - 1].action;
};

/**
 * Кто сейчас действует: пауза эффекта → окно цели → перемещение → защита → бой → активный игрок.
 *
 * **Отдельный случай — расстановка.** Она идёт **одновременно** у всех сторон, поэтому очередью её не
 * описать: `actorOf` отдаёт первого неподтверждённого (в `vs_ai` это человек), а компьютер в это же
 * время доставляет своих — за кого играть, решает `placementActorOf`. Если бы поиск брал актёром
 * `actorOf`, он ходил бы чужими картами и падал на «боец не ваш».
 */
export const actorOf = state => {
  if (state.hook === 'gameStart') {
    const waiting = (state.players ?? []).find(player => player.placementReady !== true);
    return waiting?.id ?? null;
  }
  if (state.combat?.choice) return state.combat.choice.playerId;
  if (state.targeting) return state.targeting.playerId;
  if (state.movement) return state.movement.playerId;
  if (state.combat?.stage === 'defense') return state.combat.defenderPlayerId;
  if (state.combat) return state.combat.attackerPlayerId;
  return state.turn?.playerId ?? null;
};

/**
 * Не доставил ли кто-то из **компьютеров** своих бойцов. Нужно там, где решение принимается вне очереди:
 * на расстановке слот играет сам, не дожидаясь чужого «ОК» (`app/composables/game/useGameAi.js`),
 * и поиск внутри такого решения обязан знать, что двигается именно этот слот.
 */
export const pendingPlacementAi = state =>
  (state?.players ?? [])
    .filter(player => String(player.control) === 'ai' && !playerFightersPlaced(player))
    .map(player => String(player.id))[0] ?? null;

/** Кто расставляет прямо сейчас: компьютер вне очереди, иначе — обычный действующий. */
export const placementActorOf = state =>
  state?.hook === 'gameStart' ? (pendingPlacementAi(state) ?? actorOf(state)) : actorOf(state);

const fightersOf = (state, playerId) =>
  (state.players ?? []).find(player => String(player.id) === String(playerId))?.fighters ?? [];

const enemiesOf = (state, playerId) =>
  enemyPlayersOf(state, playerId)
    .flatMap(player => player.fighters ?? [])
    .filter(fighter => fighter.currentPosition != null && fighter.currentHp > 0);

/**
 * Переключатели кэшей для замера их вклада (§48): `BOT_CACHE_DIST=0`, `BOT_CACHE_UNSEEN=0` — и правка
 * меряется на тех же сидах, а не «на глаз».
 */
const env = typeof process === 'undefined' ? {} : (process.env ?? {});
const cacheOn = name => env[name] !== '0';

/**
 * Дистанции от клетки до всех клеток — одним обходом. `bfsDistance` считает один маршрут за вызов, а
 * правилу позиции нужны десятки: расстояние до врага, «достаёт ли он отсюда», «достаём ли мы». Замер
 * показал, что именно BFS съедает время перечисления (0,056 мс на 20 обходов против 0,014 мс на ход
 * движка), поэтому карта расстояний кэшируется по объекту карты и клетке отправления.
 *
 * §48: внутри обхода клетка искалась линейно (`nodes.find` по 112 клеткам **на каждом шаге**), поэтому
 * кэш работал вполсилы. Индекс «id → клетка» строится один раз на карту (`WeakMap` по массиву узлов,
 * который форк переиспользует).
 */
const distanceCache = new WeakMap();
const mapIndexCache = new WeakMap();

const mapIndexOf = nodes => {
  if (!Array.isArray(nodes)) return new Map();
  const hit = mapIndexCache.get(nodes);
  if (hit != null) return hit;
  const index = new Map(nodes.map(node => [String(node.id), node]));
  mapIndexCache.set(nodes, index);
  return index;
};

const distanceMap = (state, from) => {
  const nodes = state.map?.nodes;
  if (!Array.isArray(nodes) || from == null) return null;

  const index = mapIndexOf(nodes);
  const key = String(from);
  let perMap = null;
  if (cacheOn('BOT_CACHE_DIST')) {
    perMap = distanceCache.get(nodes);
    if (perMap == null) {
      perMap = new Map();
      distanceCache.set(nodes, perMap);
    }
    const hit = perMap.get(key);
    if (hit) return hit;
  }

  const distances = new Map();
  const queue = [[key, 0]];
  distances.set(key, 0);
  while (queue.length > 0) {
    const [cellId, step] = queue.shift();
    const node = index.get(cellId);
    for (const neighbour of node?.neighbors ?? []) {
      const next = String(neighbour);
      if (distances.has(next)) continue;
      distances.set(next, step + 1);
      queue.push([next, step + 1]);
    }
  }

  perMap?.set(key, distances);
  return distances;
};

/** Дистанция между клетками через кэш карт: неизвестная клетка — бесконечность. */
const distanceBetween = (state, from, to) => {
  if (from == null || to == null) return Infinity;
  if (String(from) === String(to)) return 0;
  const distances = distanceMap(state, from);
  const value = distances?.get(String(to));
  return value == null ? Infinity : value;
};

/**
 * Дистанция до ближайшего врага по BFS (через кэш карт расстояний). Четвёртый аргумент `bfsDistance` —
 * предел шагов, а не «без предела»: с `null` условие `0 >= null` истинно, обход заканчивается сразу и
 * расстояние всегда `Infinity`. На этом бот двигался вслепую — шаг в сторону врага ничем не отличался
 * от шага в никуда.
 */
const distanceToNearestEnemy = (state, playerId, cellId) =>
  enemiesOf(state, playerId).reduce((best, enemy) => {
    const distance = distanceBetween(state, cellId, enemy.currentPosition);
    return distance < best ? distance : best;
  }, Infinity);

const playerOf = (state, playerId) =>
  (state.players ?? []).find(player => String(player.id) === String(playerId)) ?? null;

/**
 * Надбавка к игре карты за каждую карту сверх лимита: она всё равно уйдёт в сброс в конце хода, так
 * пусть уйдёт в дело. При излишке в две карты вес карты растёт в 1,6 раза — атаку или эффект поиск
 * предпочтёт шагу и сбросу.
 */
const CARD_OVERFLOW_BONUS = 0.3;

/**
 * Самый слабый враг, до которого бот достаёт **сейчас**: цель для сравнения карт атаки. Считается по
 * открытому полю — своя дальность (`attackRange`) и чужие бойцы, — а не по чужой руке. Отдаёт и
 * владельца бойца: правила вида «рука того самого оппонента» (`HAND { of: '$enemy' }`) проверяются
 * обещанием карты (`bot/play/cards.js`).
 */
const weakestReachable = (state, playerId) => {
  const own = fightersOf(state, playerId).filter(fighter => fighter.currentPosition != null);
  let best = null;

  for (const fighter of own) {
    const range = effectiveAttackRange(fighter);
    for (const enemy of enemiesOf(state, playerId)) {
      const distance = distanceBetween(state, fighter.currentPosition, enemy.currentPosition);
      if (distance > range) continue;
      const hp = Number(enemy.currentHp) || 0;
      if (best != null && hp >= best.hp) continue;
      const ownerId = ownerOfFighter(state, enemy.id);
      const ownerHero = playerOf(state, ownerId)?.heroId;
      best = {
        fighterId: String(enemy.id),
        playerId: ownerId,
        hp,
        type: enemy.type,
        // чем заканчивать: герой — главная цель, важный помощник (Амат, ворона) — половина, тело — мелочь
        important: enemy.type === 'hero' ? 1 : assistantImportance(ownerHero, enemy.group),
      };
    }
  }

  return best;
};

/**
 * **Добивание героя** — единственная причина отдать последний щит в атаку: удар, который может убить
 * чужого героя сейчас, стоит риска. Проверяется по открытому полю: у кого из своих бойцов хватает
 * дальности и кто подходит карте по привязке; число — печатное или обещанное (условные добавки боя не
 * учитываются, это только повод не запрещать вариант).
 */
const heroKillReachable = (state, playerId, card, value) => {
  if (!(Number(value) > 0)) return false;
  const own = fightersOf(state, playerId).filter(
    fighter => Number(fighter.currentHp) > 0 && fighter.currentPosition != null,
  );
  return enemiesOf(state, playerId).some(enemy => {
    if (String(enemy.type) !== 'hero' || (Number(enemy.currentHp) || 0) > value) return false;
    return own.some(
      fighter =>
        fighterMatchesCard(fighter, card) &&
        distanceBetween(state, fighter.currentPosition, enemy.currentPosition) <=
          effectiveAttackRange(fighter),
    );
  });
};

/** Игрок-владелец бойца: нужен правилам, которые читают чужую руку. */
const ownerOfFighter = (state, fighterId) =>
  (state.players ?? []).find(player =>
    (player.fighters ?? []).some(fighter => String(fighter.id) === String(fighterId)),
  )?.id ?? null;

/**
 * Своё определение карты или умения по `source` окна: карта могла уже уйти из зоны (объявлена в бою,
 * ушла в сброс), тогда её берём из реестра контента. Бот читает **свою** карту — как игрок, который
 * знает свою колоду; чужой руки он по-прежнему не видит.
 */
const sourceDefinition = (state, playerId, source) => {
  if (source == null) return null;
  const wanted = String(source);

  for (const zone of ['hand', 'deck', 'discard']) {
    const found = (playerOf(state, playerId)?.[zone]?.cards ?? []).find(
      card => String(card.instanceId ?? card.id) === wanted,
    );
    if (found) return found;
  }

  for (const combat of [state.combat, state.lastCombat]) {
    for (const card of [combat?.attackCard, combat?.defenseCard]) {
      if (card && String(card.instanceId ?? card.id) === wanted) return card;
    }
  }

  const skill = playerOf(state, playerId)?.skill;
  if (skill && String(skill.id) === wanted) return skill;

  return cardById(cardIdOf(wanted));
};

/**
 * Боец, которого переносит окно клеток (карта-телепорт, «Немой приговор»): правило `picked` пишет перенос
 * (`SET_FIGHTER_CELL`), оттуда и берём бойца вместе с владельцем — свой уход и **выселение врага**
 * оцениваются по-разному (`cellPlacementWeight` против `banishWeight`).
 *
 * Боец приходит тремя путями: id прямо в правиле, `$picked`/`$foe` (цель боя) и `$remembered.<ключ>`
 * — двухшаговое свойство («Инвентаризация поверхностей» Евы: сначала выбрали бойца, потом клетку)
 * кладёт выбор шага в память, и второй клик оценивается уже как перенос **этого** бойца.
 */
const cellWindowFighter = (state, playerId, targeting) => {
  const card = sourceDefinition(state, playerId, targeting?.source);
  const step = (card?.rules ?? [])
    .filter(rule => rule.moment === 'picked')
    .flatMap(rule => rule.then ?? [])
    .find(
      entry =>
        entry.action === 'SET_FIGHTER_CELL' &&
        String(entry.cellId ?? '').startsWith('$') &&
        // `$picked` — отметка этого окна, `$cell` — её имя в правиле двухшагового свойства
        ['$picked', '$cell', '$cells'].includes(String(entry.cellId ?? '')),
    );
  const wanted = String(step?.fighterId ?? '');
  if (wanted === '') return null;
  // боец из памяти шага: `$remembered.foe.0` — первый отмеченный в предыдущем окне
  if (wanted.startsWith('$remembered.')) {
    const [key, ...path] = wanted.slice('$remembered.'.length).split('.');
    let entry = state._remember?.[key] ?? null;
    for (const part of path) {
      if (entry == null) break;
      entry = Array.isArray(entry) ? entry[Number(part)] : entry[part];
    }
    const remembered = Array.isArray(entry) ? entry[0] : entry;
    return remembered == null ? null : fighterWithOwner(state, String(remembered));
  }
  // боец из боя («Врата» ставит побеждённого на песок): карта ловит его переменной `$foe`, а сама цель
  // боя открыта публично (`combat`/`lastCombat.targetFighterId`)
  if (wanted.startsWith('$')) {
    const targetId = state.lastCombat?.targetFighterId ?? state.combat?.targetFighterId;
    return targetId == null ? null : fighterWithOwner(state, targetId);
  }

  const found =
    fighterWithOwner(state, wanted) ??
    (card?.fighter == null ? null : fighterWithOwner(state, String(card.fighter)));
  if (found) return found;

  return (
    fightersOf(state, playerId)
      .map(fighter => fighterWithOwner(state, fighter.id))
      .find(entry => entry && String(entry.fighter.id) === wanted) ?? null
  );
};

/**
 * Переменные, связанные с чужим бойцом: `COMBAT { select: 'opponent' }` или
 * `FIGHTERS { side: 'opponent' }`. Нужны, чтобы отличить «мой боец на земле» от «враг на земле»:
 * у «Зеркала» и «Западни» условие про чужого, и подготовка у них разная.
 */
const enemyVarsOf = facts => {
  const vars = new Set();
  for (const fact of facts ?? []) {
    if (fact?.var == null) continue;
    const kind = String(fact?.fact ?? '');
    const side = String(
      kind === 'COMBAT'
        ? (fact.params?.select ?? fact.params?.player ?? '')
        : (fact.params?.side ?? fact.params?.player ?? ''),
    );
    if (side === 'opponent') vars.add(String(fact.var));
  }
  return vars;
};

/** Условие `FIGHTERS` проверяет чужого бойца: по `side`, `of` или переменной из `enemyVars`. */
const isEnemyTargetFact = (fact, enemyVars) => {
  if (String(fact?.fact) !== 'FIGHTERS') return false;
  const params = fact?.params ?? {};
  const side = String(params.side ?? params.player ?? '');
  if (side === 'opponent') return true;
  const ids = Array.isArray(params.fighterIds) ? params.fighterIds : [params.fighterIds];
  if (ids.some(id => typeof id === 'string' && id.startsWith('$') && enemyVars.has(id.slice(1)))) {
    return true;
  }
  const of = typeof params.of === 'string' ? params.of.replace(/^\$/, '') : '';
  return of !== '' && enemyVars.has(of);
};

const ruleFacts = rule => [...(rule?.when ?? []), ...(rule?.any ?? []).flat()];

/** Стихии, на которых карты в руке хотят видеть чужого бойца: подготовка к «Зеркалу» и подобным. */
const enemyTerrainNeeds = (state, playerId) => {
  const terrains = new Set();
  for (const card of playerCards(state, playerId)) {
    for (const rule of cardById(card?.id)?.rules ?? []) {
      const facts = ruleFacts(rule);
      const enemyVars = enemyVarsOf(facts);
      for (const fact of facts) {
        if (fact?.params?.terrain == null || !isEnemyTargetFact(fact, enemyVars)) continue;
        terrains.add(String(fact.params.terrain));
      }
    }
  }
  return terrains;
};

/**
 * Подготовка под карту из руки (`handSetup`, M7): своя клетка тем дороже, чем больше карт с
 * **позиционным** условием она делает выполнимой. Условия читаются по правилам карт, а не по id:
 * «свой рядом» (`adjacentTo`), «свой в той же области» (`areaOf`), «цель на земле» (`terrain`).
 * Возвращает **долю** выполненных условий, умноженную на силу гена: клетка не должна перевешивать ход.
 * Условия про **чужого** бойца на земле сюда не входят — их готовит перенос врага (`banishValue`),
 * а не шаг своего героя.
 */
const SETUP_STEP = 1.5;

export const handSetupBonus = (state, playerId, fighter, cellId, weights) => {
  const power = Math.max(0, Number(weights?.handSetup) || 0);
  if (power <= 0) return 0;
  const cards = playerCards(state, playerId);
  if (cards.length === 0) return 0;

  const wAdjacent = Math.max(0, Number(weights?.setupAdjacent) || 0);
  const wArea = Math.max(0, Number(weights?.setupSameArea) || 0);
  const wTerrain = Math.max(0, Number(weights?.setupTargetTerrain) || 0);
  const cell = String(cellId);
  const node = (state.map?.nodes ?? []).find(entry => String(entry.id) === cell);
  const neighbors = new Set((node?.neighbors ?? []).map(String));
  const area = new Set(heroAreaCells(state, playerId));
  const hero = fightersOf(state, playerId).find(fighter2 => fighter2.type === 'hero');
  const terrains = new Set(
    (Array.isArray(node?.terrain) ? node.terrain : [node?.terrain]).filter(Boolean).map(String),
  );
  const mine = fightersOf(state, playerId).filter(entry => String(entry.id) !== String(fighter?.id));

  let total = 0;
  let met = 0;
  for (const card of cards) {
    for (const rule of cardById(card?.id)?.rules ?? []) {
      const facts = ruleFacts(rule);
      const enemyVars = enemyVarsOf(facts);
      for (const fact of facts) {
        if (String(fact?.fact) !== 'FIGHTERS') continue;
        const params = fact?.params ?? {};
        // «враг рядом / в области / на земле» — не подготовка своего шага: это перенос (`banishValue`)
        if (isEnemyTargetFact(fact, enemyVars)) continue;
        if (params.adjacentTo != null && params.terrain == null) {
          total += wAdjacent;
          if (mine.some(entry => neighbors.has(String(entry.currentPosition)))) met += wAdjacent;
          continue;
        }
        if (params.areaOf != null) {
          total += wArea;
          const sameArea =
            hero?.currentPosition != null && area.has(cell) && cell !== String(hero.currentPosition);
          if (sameArea) met += wArea;
          continue;
        }
        if (params.terrain != null) {
          total += wTerrain;
          const wanted = String(params.terrain);
          if (terrains.has(wanted) || (state.map?.nodes ?? []).some(entry => {
            if (!(entry.neighbors ?? []).map(String).includes(cell)) return false;
            const list = Array.isArray(entry.terrain) ? entry.terrain : [entry.terrain];
            return list.filter(Boolean).map(String).includes(wanted);
          })) {
            met += wTerrain;
          }
        }
      }
    }
  }
  if (total <= 0) return 0;

  return power * SETUP_STEP * (met / total);
};

/**
 * **Стык земель как место смерти** (`junctionValue`, Ева, «Девять жизней»). Вернуться после гибели она
 * может только в клетку **той же области** (`CELLS { areaOfCell: '$death' }`), поэтому клетка на стыке
 * двух-трёх земель открывает выбор области, а вместе с ним и клетку для возврата. Надбавка считается
 * только герою и только пока возврат возможен (`value.js: canReturn`): тело на стыке не оживает, а без
 * жетона жизнь одна. При `junctionValue = 0` — ноль.
 */
const JUNCTION_STEP = 1;

const junctionCellBonus = (state, playerId, fighter, cellId, weights) => {
  const power = Math.max(0, Number(weights?.junctionValue) || 0);
  if (power <= 0 || fighter == null || String(fighter.type) !== 'hero') return 0;
  if (!canReturn(playerOf(state, playerId))) return 0;
  const node = (state.map?.nodes ?? []).find(entry => String(entry.id) === String(cellId));
  const terrains = nodeAllTerrains(node).length;

  return power * JUNCTION_STEP * Math.min(2, Math.max(0, terrains - 1));
};

/**
 * Вес клетки для переноса своего бойца: тот же набор понятий, что у шага, но **другая цена** — перенос не
 * тратит маршрут, поэтому клетку оцениваем саму по себе (`teleportWeight`): выйти из-под удара можно и
 * без того, чтобы «доставать дальше» (мечнику это недоступно, а телепорту — нет), а срезанный путь
 * добавляет `shortcut`. Ноль не отдаём: обязательное окно с нулевыми весами иначе нечем закрыть.
 */
export const cellPlacementWeight = (state, playerId, fighter, cellId, weights) => {
  const cell = Number(cellId);
  const range = effectiveAttackRange(fighter);
  const here = fighter.currentPosition;
  const hereDistance = distanceToNearestEnemy(state, playerId, here);
  const distance = distanceToNearestEnemy(state, playerId, cell);
  const improves = !(hereDistance <= range) && distance <= range;
  // уход: сейчас по нам достают, с новой клетки — нет. Требования «бить оттуда» нет намеренно: у
  // телепорта нет пути, и бегство само по себе — выгода (иначе Снежная ворона не уходила из-под удара)
  const escape =
    threatenedBy(state, playerId, here) > 0 && threatenedBy(state, playerId, cell) === 0;
  const closer = !improves && !escape && distance < hereDistance;
  const kind = improves ? 'step' : escape ? 'away' : closer ? 'closer' : 'idle';
  const affinity = affinityOf(state, playerId);
  // перенос ставит бойца туда, где его и встретит чужой ход: под чужими стволами стоять невыгодно и
  // герою тоже (раньше штраф был только у хрупкого тела, и обмен отправлял Дороти под удар)
  const body = String(fighter.type) !== 'hero';

  return Math.max(
    0.01,
    teleportWeight(weights, {
      kind,
      affinity: onAffinity(state, cell, affinity),
      // перенос — разовое решение, а не цепочка шагов: перекрытие считаем по самой клетке и без самого
      // бойца в занятости (иначе «остаться на месте» ничего не стоит, а прирост шага нужен только шагу)
      guard: body ? guardValue(state, playerId, cell, { skip: fighter.id }) : 0,
      exposed: exposureValue(state, playerId, cell),
      shortcut: Math.max(0, hereDistance - distance),
      // подготовка под карту из руки (M7): клетка, делающая условие выполнимым, дороже
      setup: handSetupBonus(state, playerId, fighter, cell, weights),
    }) + junctionCellBonus(state, playerId, fighter, cellId, weights),
  );
};

/**
 * Обмен местами двух бойцов (`SWAP_FIGHTERS`), открытый окном выбора: пара берётся из правила `picked`
 * карты или умения, а не из клика, поэтому обоим вариантам клика цена одна — выбирает не «на кого
 * нажать», а «меняться или нет». Обмен бесплатен, поэтому прирост позиции честно сравнивается с нулём.
 */
const swapPairOf = (state, playerId, targeting, candidateFighterId) => {
  const card = sourceDefinition(state, playerId, targeting?.source);
  const step = (card?.rules ?? [])
    .filter(rule => rule.moment === 'picked')
    .flatMap(rule => rule.then ?? [])
    .find(entry => entry.action === 'SWAP_FIGHTERS');
  if (step == null) return null;

  const mine = fightersOf(state, playerId);
  const resolve = value => {
    const wanted = String(value ?? '');
    if (wanted === '$picked' || wanted === '$foe' || wanted === '$target') {
      return fighterWithOwner(state, candidateFighterId)?.fighter ?? null;
    }
    return mine.find(fighter => String(fighter.id) === wanted) ?? null;
  };
  const a = resolve(step.a);
  const b = resolve(step.b);

  return a && b ? [a, b] : null;
};

/**
 * Прирост позиции от обмена — **взвешенный по типу бойца**: герой дороже помощника. Обмен меняет местами
 * двух своих, и «позиция» у них не равная валюта: герой решает партию, а тело помощника — расход. Поэтому
 * прирост считается по каждому бойцу отдельно и умножается на его вес из набора (`swapHero` 2,5 /
 * `swapBody` 0,5): увезти Дороти из-под удара дороже, чем подставить Тото. Прежняя односторонняя шкала —
 * это значения 1/1 в наборе, а не отдельный выключатель.
 */
export const swapDelta = (state, playerId, weights, [a, b]) => {
  if (a.currentPosition == null || b.currentPosition == null) return 0;
  // прирост позиции взвешивается по типу бойца: увезти героя дороже, чем подставить тело
  const worthOf = fighter =>
    String(fighter.type) === 'hero'
      ? Number(weights?.swapHero) || SWAP_HERO
      : Number(weights?.swapBody) || SWAP_BODY;
  const moved = (first, second) =>
    worthOf(first) *
      (cellPlacementWeight(state, playerId, first, second.currentPosition, weights) -
        cellPlacementWeight(state, playerId, first, first.currentPosition, weights)) +
    worthOf(second) *
      (cellPlacementWeight(state, playerId, second, first.currentPosition, weights) -
        cellPlacementWeight(state, playerId, second, second.currentPosition, weights));

  return moved(a, b);
};

/** Сколько «стоит» один ход чужого удара по герою в шкале обмена (M6, `swapThreat`). */
const SWAP_THREAT_STEP = 3;

/**
 * Танковая часть обмена (`swapThreat`) и экстренный выход (`swapEmergency`), M6.
 *
 * `swapThreat` — подставить тело под удар: ценность растёт с опасностью клетки героя (`exposureValue`,
 * 0…1). `swapEmergency` — то же, но когда иначе не спастись: рука пуста (играть нечем) или это последнее
 * действие хода (уйти шагом уже не успеем). Оба гена читаются из набора; пока сиды нулевые — ноль.
 */
export const swapThreatWorth = (state, playerId, weights, pair) => {
  const threat = Math.max(0, Number(weights?.swapThreat) || 0);
  const emergency = Math.max(0, Number(weights?.swapEmergency) || 0);
  if ((threat <= 0 && emergency <= 0) || pair == null) return 0;
  const hero = pair.find(fighter => String(fighter.type) === 'hero');
  if (hero?.currentPosition == null) return 0;
  const exposure = exposureValue(state, playerId, hero.currentPosition);
  if (!(exposure > 0)) return 0;

  let value = threat * SWAP_THREAT_STEP * exposure;
  const hand = ((state.players ?? []).find(player => String(player.id) === String(playerId))?.hand
    ?.cards ?? []).length;
  const starved = hand <= 1;
  const lastAction = remainingActions(state) <= 1;
  if (emergency > 0 && (starved || lastAction)) value += emergency * exposure * SWAP_THREAT_STEP;
  return value;
};

/** Цена одного шага «тело впереди героя» в шкале обмена — та же, что у танковой части (`SWAP_THREAT_STEP`). */
const PAIR_TANK_STEP = 3;

/**
 * **Танковая пара** (`pairTank`, Дороти с Тото): кто примет следующий удар.
 *
 * `swapThreat` подставляет тело под удар **сейчас** — когда клетка героя уже простреливается. Это другая
 * ось: пара стоит так, чтобы к герою шли **через тело**. Обмен местами переставляет их, поэтому значение —
 * разница «насколько тело впереди героя до и после». Впереди — значит ближе к чужому герою (он и есть цель,
 * за которой победа): путь к Дороти через Тото длиннее на это расстояние, и первым под удар попадает тело.
 *
 * Против дальника приём бесполезен: он достаёт Дороти не подходя, поэтому дальность соперника входит
 * множителем (`genes-design.md`: «`pairTank` × дальность соперника»). При `pairTank = 0` — ноль.
 */
export const pairTankWorth = (state, playerId, weights, pair) => {
  const power = Math.max(0, Number(weights?.pairTank) || 0);
  if (power <= 0 || pair == null) return 0;
  const hero = pair.find(fighter => String(fighter.type) === 'hero');
  const body = pair.find(fighter => String(fighter.type) !== 'hero');
  if (hero == null || body == null) return 0;
  if (hero.currentPosition == null || body.currentPosition == null) return 0;
  // пара — только своя: обмен с чужим бойцом («Бригадир» Евы) считает свою выгоду иначе
  const ownerOf = fighter =>
    String(fighterWithOwner(state, fighter.id)?.player?.id ?? '') === String(playerId);
  if (!ownerOf(hero) || !ownerOf(body)) return 0;

  const foe = nearestFoeHero(state, playerId);
  const foeCell = foe?.fighter?.currentPosition;
  if (foeCell == null) return 0;
  const range = effectiveAttackRange(foe.fighter);
  const rangeFactor = Math.max(0, Math.min(1, (3 - range) / 2));
  if (rangeFactor <= 0) return 0;

  const front = (heroCell, bodyCell) =>
    Math.max(
      -1,
      Math.min(
        1,
        (distanceBetween(state, heroCell, foeCell) - distanceBetween(state, bodyCell, foeCell)) / 3,
      ),
    );
  // обмен меняет бойцов местами: считаем, насколько пара станет «тело впереди» по сравнению с сейчас
  const gain =
    front(body.currentPosition, hero.currentPosition) -
    front(hero.currentPosition, body.currentPosition);

  return power * PAIR_TANK_STEP * rangeFactor * gain;
};

/**
 * Насколько выгодно выселить **чужого** бойца на клетку (перенос врага телепортом): под мои удары — да,
 * далеко от своего героя — да, на **свою** стихию врага — нет. Раньше такие окна весили `weights.pick`,
 * то есть врага ставили куда попало.
 */
/** План Б без Тото (M8): тело с группой `toto` мертво, а его карты ещё в колоде. */
export const planBOf = (state, playerId) => {
  if (aliveSiblings(state, playerId, 'toto') > 0) return null;
  // герой без Тото (у всех, кроме Дороти) режим не получает: привязанных карт нет
  if (tiedCardsRemaining(state, playerId, 'toto') <= 0) return null;
  const defense = rewardOf(state, playerId, 'noTotoDefense');
  const draw = rewardOf(state, playerId, 'noTotoDraw');
  const aggression = rewardOf(state, playerId, 'noTotoAggression');
  if (defense <= 0 && draw <= 0 && aggression <= 0) return null;
  return { defense, draw, aggression };
};

/** Ген героя для решений без весов (оценки, которые считаются до выбора политики). */
const rewardOf = (state, playerId, key) => {
  try {
    const value = genesOf(String(heroIdOfState(state, playerId) ?? ''))?.[key];
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
};

export const banishValue = (state, playerId, foe, cellId) => {
  const cell = Number(cellId);
  const myReach = fightersOf(state, playerId).filter(
    fighter =>
      distanceBetween(state, cell, fighter.currentPosition) <= effectiveAttackRange(fighter),
  ).length;
  const owner = fighterWithOwner(state, foe?.id);
  const theirHero = owner
    ? fightersOf(state, owner.player.id).find(fighter => fighter.type === 'hero')
    : null;
  const isolation =
    theirHero?.currentPosition == null
      ? 0
      : Math.min(3, distanceBetween(state, cell, theirHero.currentPosition));
  const theirAffinity = owner ? new Set(terrainAffinity(owner.player.heroId)) : new Set();
  const badForThem = onAffinity(state, cell, theirAffinity) ? -0.5 : 0;
  // выселение на **мою** землю (M7c): там играют мои карты от стихии, и клетка для врага хуже
  const myAffinity = new Set(terrainAffinity(heroIdOfState(state, playerId)));
  const myTerrain = onAffinity(state, cell, myAffinity) ? rewardOf(state, playerId, 'banishToTerrain') : 0;
  // перенос врага на землю, которой ждёт карта в руке («Зеркало» ждёт врага на льду, «Западня» —
  // на песке): это подготовка, а не только «моя земля». Ген `setupTargetTerrain` до этого не работал
  // там, где условие карты — про чужого бойца.
  const setupTerrains = enemyTerrainNeeds(state, playerId);
  const setup =
    setupTerrains.size > 0 && terrainsOf(state, cell).some(terrain => setupTerrains.has(terrain))
      ? Math.max(0, rewardOf(state, playerId, 'setupTargetTerrain'))
      : 0;

  return myReach + isolation * 0.4 + badForThem + myTerrain * 0.6 + setup * 0.6;
};

/** Сброс карты кормит ресурс героя (метка осколка Снежной королевы) — это вложение, а не трата. */
const fuelsResource = (card, tags) => {
  if (!card || tags.size === 0) return false;
  for (const tag of cardTags(card)) {
    if (tags.has(tag)) return true;
  }
  return false;
};

/**
 * Средняя сила карт атаки в своей руке и колоде: точка отсчёта для оценки карты в бою, поэтому
 * «сильная карта» — это сильная **для своей колоды**, а не вообще. Бот считает по своим картам — как
 * игрок, который знает свою колоду.
 */
const averageAttackStrength = (state, playerId) => {
  const player = playerOf(state, playerId);
  const cards = [...(player?.hand?.cards ?? []), ...(player?.deck?.cards ?? [])].filter(
    card => card.type === 'attack' || card.type === 'hybrid',
  );
  if (cards.length === 0) return 0;

  const total = cards.reduce((sum, card) => sum + Math.max(0, Number(card.value) || 0), 0);
  return total / cards.length;
};

/**
 * **Разгон осколков** (`accelerateShard`, Снежная королева). Пока ресурс героя ниже порога, сыгранная
 * карта с его меткой — это ещё и шаг ресурса: карта уходит в сброс, а осколки считаются именно по сбросу
 * (`bot/play/resources.js`). Надбавка входит в вес карты, поэтому «сыграть метку» конкурирует с ударом
 * числом, а не надеждой, и заканчивается, как только порог взят. При `accelerateShard = 0` — ноль.
 */
export const shardRushBonus = (state, playerId, card, weights) => {
  const power = Math.max(0, Number(weights?.accelerateShard) || 0);
  if (power <= 0 || card == null) return 0;
  const player = playerOf(state, playerId);
  const resource = resourceOf(player);
  // порог взят — ускорять нечего; ресурса-метки у героя нет — надбавка не его
  if (!(resource.need > 0) || resource.ready >= resource.need) return 0;
  const wanted = resourceTags(player?.heroId);
  if (wanted.size === 0) return 0;
  const tags = cardTags(card);

  return [...wanted].some(tag => tags.has(tag)) ? power : 0;
};

/**
 * Чем защищаться: число объявленной карты, если оно уже открыто (граница та же, что у проекции —
 * `reveal | resolve | close`), иначе ожидание по остатку колоды соперника. Подглядывать в
 * `combat.attackValue` нельзя: проекция отдаёт его владельцу карты, а живой защитник числа не видит.
 */
const defenseThreat = (state, playerId) => {
  const revealed = ['reveal', 'resolve', 'close'].includes(state.combat?.stage);
  return revealed ? Number(state.combat.attackValue) || 0 : expectedAttack(state, playerId);
};

/**
 * Вес клетки на расстановке: тела ставятся не наугад, а на **подходы к своему герою**. Прежняя расстановка
 * давала всем клеткам один вес, поэтому духи Ифрита перекрывали пустой угол области, а единственный проход
 * к герою оставался свободным (партия `game_mwrr752u_wu47pm`). Считаются две вещи: насколько дольше станет
 * врагам идти до моего героя (`placementGuardValue`) и насколько клетка далеко от героя — тело, которое
 * два хода идёт к бою, перекрытием не работает. Ген `place` (`0` возвращает прежний «всем по единице»).
 */
const PLACE_GUARD = 10;
const PLACE_FAR = 0.5;
const PLACE_NEAR_STEPS = 2;
/** Штраф за постановку тела вплотную к уже стоящему своему: область соперника снимет пачку за один ход. */
const PLACE_CROWD = 4;
/**
 * Тото — **якорь обмена**, а не просто тело: в конце хода Дороти встаёт на его клетку, поэтому дальняя
 * клетка коридора даёт ей больше, чем ближняя. Перекрытие пути у обеих клеток одного коридора одинаково
 * (`placementGuardValue` упирается в потолок 3), и без этой надбавки ближняя клетка выигрывала штрафом
 * `PLACE_FAR` — Тото останавливался за шаг до узкого места (партия `game_mx0fkuc1_44w11w`).
 */
const TOTO_ANCHOR = 3;

/** Герой этого игрока: по нему политика берёт профиль пака (`bot/play/hero-profiles.js`). */
const heroIdOfState = (state, playerId) => String(playerOf(state, playerId)?.heroId ?? '');

/**
 * Сколько **своих** бойцов стоит вплотную к клетке (соседняя клетка). Оценивается только для помощников:
 * герой в пачке — редкость, а духи/гарпии гибнут от одной области все сразу, поэтому профиль героя
 * платит за разнесение (`spread`, `bot/play/policy.js: CROWD_STEP`).
 */
const clusterAt = (state, playerId, cellId, selfId) => {
  if (cellId == null) return 0;
  return fightersOf(state, playerId).filter(
    entry =>
      String(entry.type) !== 'hero' &&
      String(entry.id) !== String(selfId) &&
      (Number(entry.currentHp) || 0) > 0 &&
      entry.currentPosition != null &&
      distanceBetween(state, entry.currentPosition, cellId) <= 1,
  ).length;
};

export const placementWeight = (state, playerId, fighter, cellId, weights) => {
  const power = gene('place', weights?.place ?? 1);
  if (!(power > 0)) return 1;
  const hero = fightersOf(state, playerId).find(
    entry => entry.type === 'hero' && entry.currentPosition != null,
  );
  const far =
    hero == null
      ? 0
      : Math.max(0, distanceBetween(state, hero.currentPosition, cellId) - PLACE_NEAR_STEPS);
  // герой ставится движком на номерную клетку: перекрытие считаем только для остальных тел
  if (String(fighter.type) === 'hero') return 1;

  // пачку своих область соперника снимает целиком, поэтому второе тело рядом с первым — плохая клетка
  const spread = Math.max(0, Number(weights?.spread) || 0);
  const crowd = spread > 0 ? PLACE_CROWD * clusterAt(state, playerId, cellId, fighter.id) : 0;
  const guard = PLACE_GUARD * placementGuardValue(state, playerId, cellId);
  // Тото у Дороти — трамплин для обмена: чем дальше он стоит, тем дальше прыгнет героиня. Надбавка
  // не отменяет перекрытие пути, а выбирает **дальний** конец того же коридора.
  const anchorSteps =
    hero == null
      ? 0
      : Math.max(0, Number(distanceBetween(state, hero.currentPosition, cellId)) || 0);
  const anchor =
    String(heroIdOfState(state, playerId)) === 'dorothy' &&
    String(fighter.id ?? fighter.group ?? '') === 'toto'
      ? TOTO_ANCHOR * Math.min(6, anchorSteps)
      : 0;

  return Math.max(0.2, 1 + power * (guard - PLACE_FAR * far - crowd) + anchor);
};

/** Действия на расстановке: поставить бойца на подсветку — и по весу клетки, — либо подтвердить. */
const placementActions = (state, playerId, weights, weightsOf = null) => {
  const options = [];

  for (const fighter of fightersOf(state, playerId)) {
    if (fighter.currentPosition != null) continue;
    const ui = runUi(state, playerId, { selectedFighterId: fighter.id });
    // вес клетки — по роли бойца: герой и тело получат разные наборы, когда это включит M6
    const mine = weightsOf == null ? weights : weightsOf(fighter);
    for (const cellId of ui.highlightedCellIds ?? []) {
      options.push({
        weight: placementWeight(state, playerId, fighter, cellId, mine) + handSetupBonus(state, playerId, fighter, cellId, mine),
          action: {
            type: 'PICK',
            kind: 'cell',
            id: Number(cellId),
            fighterId: fighter.id,
          },
        });
      }
    }

    const ui = runUi(state, playerId);
    if (ui.modals?.pickNumHero) {
      for (const fighter of fightersOf(state, playerId)) {
        if (fighter.type !== 'hero') continue;
        options.push({
          weight: 1,
          action: { type: 'PICK', kind: 'fighter', id: fighter.id },
        });
      }
    }
    if (ui.controls?.ok?.visible && ui.controls.ok.enabled) {
      options.push({ weight: 3, action: { type: 'UI_OK' } });
    }

    return options;
  };

/**
 * Кого двигать в открытом окне: список из окна, а `null` — «ходят все» — так окно открывает обычное
 * перемещение. Пропустить `null` нельзя: бот объявлял перемещение и сразу его заканчивал — 30% действий
 * уходило в «добор», а настоящих шагов было 1%.
 */
const movementFighters = (state, playerId, movement) => {
  const own = fightersOf(state, playerId).filter(fighter => fighter.currentPosition != null);
  const allowedIds = movement.fighters == null ? null : new Set(movement.fighters.map(String));
  const allowed =
    allowedIds == null ? own : own.filter(fighter => allowedIds.has(String(fighter.id)));
  // Замороженный боец может стоять в списке окна эффекта рядом с тем, кто ещё может идти. Движок
  // для такого окна подставляет клетки единственного подвижного, поэтому без этой проверки бот
  // предлагал `PICK` замороженному, и партия падала (`PICK: боец dorothy заморожен`).
  return allowed
    .filter(fighter => movementFighterRejection(state, movement, playerId, fighter.id) == null)
    .map(fighter => fighter.id);
};

/** Стихии клетки: постоянные и временные (дополнительный кусок до конца хода) — одним списком. */
const terrainsOf = (state, cellId) =>
  nodeAllTerrains((state.map?.nodes ?? []).find(node => String(node.id) === String(cellId)));

/**
 * «Своя земля» для шага: стихии паспорта героя **плюс** стихии, которые читают карты в руке (запрос
 * владельца, m01705: держишь карту от льда — выгодно перепозиционироваться на лёд). Второе — живое, а не
 * паспортное: карта уйдёт из руки, и подсказка уйдёт вместе с ней.
 */
const affinityOf = (state, playerId) => {
  const terrains = new Set(terrainAffinity(playerOf(state, playerId)?.heroId));
  if (gene('handterrain', 1) > 0) {
    for (const terrain of handTerrains(playerCards(state, playerId))) terrains.add(terrain);
  }

  return terrains;
};

/**
 * «Упрямство странницы»: стихии паспортов соперников — по ним бот видит клетку, которая кормит **их** карты
 * (`.docs/bot-strategies.md` п. 2 «б»). Стихии из их рук неизвестны (чужой руки бот не видит), поэтому
 * берётся паспорт пака: `terrainAffinity`.
 */
const foeAffinityOf = (state, playerId) => {
  const terrains = new Set();
  for (const player of state.players ?? []) {
    if (String(player.id) === String(playerId)) continue;
    for (const terrain of terrainAffinity(player.heroId)) terrains.add(terrain);
  }

  return terrains;
};

/** Стоит ли клетка на «своей» стихии героя: стихии из паспорта против стихий клетки. */
const onAffinity = (state, cellId, affinity) => {
  if (affinity.size === 0 || cellId == null) return false;
  return terrainsOf(state, cellId).some(terrain => affinity.has(terrain));
};

/** Сколько врагов достаёт до клетки: их дальность против расстояния по кэшу карт. */
const threatenedBy = (state, playerId, cellId) =>
  enemiesOf(state, playerId).filter(
    enemy => distanceBetween(state, cellId, enemy.currentPosition) <= effectiveAttackRange(enemy),
  ).length;

/** Сколько врагов достаём мы с клетки своей дальностью. */
const reachFrom = (state, playerId, cellId, range) =>
  enemiesOf(state, playerId).filter(
    enemy => distanceBetween(state, cellId, enemy.currentPosition) <= range,
  ).length;

/**
 * Классификация шага «отход»: выйти из-под удара. Обычно отход засчитывается, только если с новой клетки
 * мы тоже достаём врага — «уйти, откуда бьёшь». Если в руке нет защиты (`defense` / `hybrid`) или карт
 * ≤ 1, отвечать на удар нечем, поэтому отход разрешён и вне своей дистанции: иначе такие клетки не
 * попадают в перечень, и бот стоит под ударом, «завершая перемещение» с весом `movePassIdle`.
 */
export const isEscapeStep = ({
  improves = false,
  threatenedNow = 0,
  threatenedThere = 0,
  reachThere = 0,
  distance = 0,
  best = 0,
  starving = false,
} = {}) =>
  !improves &&
  threatenedNow > 0 &&
  threatenedThere === 0 &&
  (reachThere > 0 || starving) &&
  distance > best;

/** Ближе этого чужой герой считается подошедшим: тогда тело встаёт в проход (перекрытие пути). */
const HERO_ALERT = 3;

/**
 * Грозит ли что-то герою: 1 — чужой герой ближе `HERO_ALERT`, 0 — нет. Тело ставится в проход только
 * по этому сигналу: «блокировать» на пустой доске значит отказываться от боя и тянуть партию.
 */
const heroDanger = (state, playerId, limit = HERO_ALERT) => {
  const myHero = fightersOf(state, playerId).find(fighter => fighter.type === 'hero');
  if (myHero?.currentPosition == null) return 0;
  const nearest = enemiesOf(state, playerId)
    .filter(fighter => fighter.type === 'hero' && fighter.currentPosition != null)
    .reduce(
      (value, fighter) =>
        Math.min(value, distanceBetween(state, myHero.currentPosition, fighter.currentPosition)),
      Infinity,
    );

  return nearest <= limit ? 1 : 0;
};

/**
 * Ходы в перемещении: шаги по подсвеченным клеткам и «закончить».
 *
 * Шаг оценивается по прогрессу **за маневр**, а не по соседней клетке: `step` — выходим на дистанцию
 * удара, `stepCloser` — подходим ближе, чем уже были в этом маневре, `stepIdle` — топтание на месте
 * (политики дают ему вес 0, то есть «не предлагаем»). Без сравнения с лучшим достигнутым бот ходил
 * туда-обратно: клетка «ближе к врагу» находится всегда, и один маневр набирал десятки шагов
 * (75 в разборе) — партия не заканчивалась.
 *
 * Позиция: если боец достаёт **дальше** ближайшего врага, шаг из-под его удара — это `away`
 * (кайтить может тот, у кого дальность больше). Шаг на свою стихию получает премию `terrain`,
 * а закончить маневр на выгодной позиции — премию `hold`.
 */
/**
 * **Предохранителя от серии отходов больше нет** (§92). Он был: первый отход в ходу — как решила
 * политика, каждый следующий — по цене `ESCAPE_PENALTY` от предыдущей.
 *
 * Почему снят:
 * 1. В живой партии он **не срабатывал никогда**: счётчик был ключом по объекту бойца, а `runAction`
 *    форкает состояние и `forkFighter` создаёт новый объект на каждое действие
 *    (`shared/helpers/fork.js:52`) — счётчик обнулялся каждой правкой.
 * 2. В замере он, наоборот, липнул: два перечисления на одном состоянии видели разную цену шага
 *    (`5,25 → 0,84 → 0,13`, §91.1), и из-за этого первый контр-фактический замер множителей соврал
 *    (5,0% «переворотов» вместо 1,2%).
 * 3. Починка «считать совершённые отходы» сделана и проверена пробами: даже с рабочим счётчиком
 *    (ключ по `playerId:fighterId:ход`, запись только по совершённому шагу) он ни разу не превысил
 *    порог — **0 из 2099 проверок**, максимум один отход за ход у бойца. Два действия в ходу просто не
 *    дают серии, от которой он защищал: «качели» лечатся сравнением с лучшей достигнутой дистанцией
 *    (см. выше про `step`/`stepCloser`/`stepIdle`) и лимитом шагов партии.
 *
 * Поэтому механика удалена, а не оставлена «на всякий случай»: мёртвая эвристика путает замеры.
 * Разбор — `.docs/hero-balance.md` §92.
 */
/**
 * Здоровье, до которого помощник считается телом из прохода: под чужими стволами стоять незачем.
 * Порог 5, а не 3: Амат уходила в тыл на 3 hp из 8, то есть почти перед смертью, и её карты («Амат ждёт»,
 * «Амат разрывает») доживали до сброса (замер §75, `.docs/tasks.md`).
 */
const BODY_HARDY = 5;
/**
 * Сколько «шагов в никуда» (без смены дистанции) предлагать одному бойцу. Клетки без прироста перекрытия
 * не предлагаются вовсе, а из клеток с приростом остаются лучшие: иначе планировщику достаются сотни
 * равноценных вариантов на ход и он думает минутами (m02668).
 */
const IDLE_GUARD_CELLS = 2;
/**
 * Сколько клеток **своей стихии** без смены дистанции предлагать бойцу. Это не топтание: у паков на своей
 * земле играют карты, и без такого ведра шаг на лаву рядом с врагом не попадал в перечень вовсе.
 */
const IDLE_GROUND_CELLS = 2;

/**
 * «Что уже достигнуто» по бойцу **за ход**: лучшая достигнутая дистанция и посещённые клетки. Ключ —
 * объект бойца: он живёт, пока не сменятся игрок и данные, то есть на один форк. Ход кончился — память
 * сбрасывается. Считается один раз на бойца за ход: окно движок переоткрывает на каждом шаге.
 *
 * **Это мемо, а не счётчик**: запись идёт `set` (идемпотентно), роста «за ход» нет, поэтому перечисление
 * остаётся чистым — второй вызов на том же состоянии даёт те же веса (тест `decide-idempotent.test.js`).
 * Счётчик отходов, который вёл себя иначе, удалён в §92; новую память в перечисление не добавлять без
 * такой же проверки.
 */
let seenState = new WeakMap();
let lastTurn = -1;

/** Сбросить память за ход, если номер хода сменился. Вызывается на каждом перечислении действий. */
const noteTurn = state => {
  const index = Number(state?.turn?.index) || 0;
  if (index !== lastTurn) {
    lastTurn = index;
    seenState = new WeakMap();
  }
};

/**
 * Есть ли в руке карта, которой нужен **неподвижный** герой. Условие пишут двумя способами:
 * `FIGHTERS { movedThisTurn: false }` («Генеральный директор по ничегонеделанию» Евы) и
 * `FIGHTERS { movedThisTurn: true, max: 0 }` («Кара стража», «Суд молчит», «Книга мёртвых» Анубиса).
 * Пока такая карта в руке, шаг героя отнимает у неё силу, и профиль героя (`handstill`) делает шаг дешевле
 * (m01226). Признак читается по правилам карты, а не по её id: другая колода с тем же условием получит
 * то же поведение.
 */
const stillWanted = cards =>
  (cards ?? []).some(card =>
    (cardById(card?.id)?.rules ?? []).some(rule =>
      [...(rule.when ?? []), ...(rule.any ?? []).flat()].some(
        fact =>
          String(fact?.fact) === 'FIGHTERS' &&
          (fact?.params?.movedThisTurn === false ||
            // `max` пишут и на уровне триггера, и внутри `params` (`runFacts` переносит первое во второе)
            (fact?.params?.movedThisTurn === true &&
              Number(fact?.params?.max ?? fact?.max) === 0)),
      ),
    ),
  );

const movementActions = (
  state,
  playerId,
  movement,
  weights,
  { afterCard = false, weightsOf = null } = {},
) => {
  noteTurn(state);
  const options = [];
  const affinity = affinityOf(state, playerId);
  // Упрямство странницы: стихии паспортов соперников (и карт в их руке бот не знает). Шаг на них — контроль поля
  // (`.docs/bot-strategies.md` п. 2 «б»): пока там стоит моё тело, карты соперника «от стихии» не работают
  // так свободно, а само тело перекрывает ему выгодную клетку.
  const foeAffinity = foeAffinityOf(state, playerId);
  // стихии, которые читают именно карты в руке: шаг «в никуда» на такую клетку предлагается, только пока
  // такая карта есть (m00354) — иначе бот топтал лаву без карты и тратил на это ход
  const handGround =
    gene('handterrain', 1) > 0 ? new Set(handTerrains(playerCards(state, playerId))) : new Set();
  // шаг героя против карты «не двигалась»: пока такая карта в руке, шаг дешевеет на `handstill`
  // (профиль Евы) — мобильность 3 при дальности 1 даёт выбор, когда именно шагнуть (m01226)
  const stillPower = stillWanted(playerCards(state, playerId))
    ? Math.max(0, gene('handstill', Number(weights?.handstill) || 0))
    : 0;
  const stillFactor = Math.max(0, 1 - stillPower);
  // «Опасная дистанция» (п. 7) включается по часам партии: своя колода не тоньше чужой — спешить некуда, и
  // шаг в контакт без удара — потеря темпа; тоньше — наоборот, давить выгоднее, и штраф не нужен
  const clockOk = deckSize(state, playerId) >= rivalDeckSize(state, playerId);
  const lastAction = remainingActions(state) <= 1;
  let usefulStep = false;
  let holdHere = false;
  // зона контроля (M7c): сколько врагов в области моих карт — одинаково для всех клеток хода
  const areaFoes = enemiesInArea(state, playerId);
  // лучшее перекрытие среди своих тел на текущих клетках: «закончить перемещение» в проходе — тоже ход
  let wallGuard = 0;
  let wallRoute = 0;
  // пустая рука — бить нечем; рука без защиты — отвечать нечем. В обоих случаях отход разрешён и вне
  // своей дистанции (см. `isEscapeStep`)
  const held = playerCards(state, playerId);
  const starving =
    held.length <= 1 || !held.some(card => ['defense', 'hybrid'].includes(String(card?.type)));
  // враг бьёт дальше нас: догнать важнее, чем сохранить карту (надбавка `boostChase`)
  const myRange = Math.max(
    0,
    ...fightersOf(state, playerId).map(entry => effectiveAttackRange(entry)),
  );
  const foeRanged = enemiesOf(state, playerId).some(entry => effectiveAttackRange(entry) > myRange);
  // усиление движения: свои карты с бонусом; у перемещения от эффекта усиления нет, и второе усиление
  // за действие движок тоже не даёт (`movement.bonusUsed`) — ровно те же условия, что у фазы
  const boostIds =
    movement?.source == null && movement?.bonusUsed !== true ? bonusCardIds(state, playerId) : [];
  // клетки карты по id: цена стыка земель (`junctionValue`) и подготовки (`handSetup`) считается на шаг,
  // поэтому индекс строится один раз на окно, а не линейным поиском на каждую клетку
  const nodesById = mapIndexOf(state.map?.nodes);
  // вернуться после гибели может только герой, и только пока жетон цел (`value.js: canReturn`)
  const heroReturns = canReturn(playerOf(state, playerId));
  const setupMemo = new Map();
  /**
   * Окно эффекта «переместите **одного из двух**» (`oneOf`: «Помилование» Анубиса, «Золотая шапка»):
   * шаг второго бойца откатывает первого на исходную клетку (`shared/actions/movement.js:
   * rollbackOtherFighter`). Бот об этом не знал и квитался между ними: Амат шаг, Анубис шаг (Амат
   * откатилась), Амат шаг… — окно не закрывалось, партия против компьютера не доходила до конца.
   * Поэтому после первого шага двигать можно только того, кого уже повели; выбор остаётся до него.
   */
  const oneOfActive =
    movement?.oneOf === true && movement?.activeFighterId != null
      ? String(movement.activeFighterId)
      : null;
  // Эффект на проходе: статус, урон и лечение на клетках маршрута. Без цены этих эффектов шаг
  // на занятую врагом клетку выглядит как «шаг в никуда».
  const passStatus = String(movement?.statusOnPass?.status ?? '');
  const passDamage = Number(movement?.damageOnPass) || 0;
  const passHeal = Number(movement?.healOnPass) || 0;
  const passValueOn = gene('pass', 1) > 0;

  for (const fighterId of movementFighters(state, playerId, movement)) {
    // «одного из двух»: второй боец откатил бы первого — не предлагаем его вовсе (см. `oneOfActive`)
    if (oneOfActive != null && String(fighterId) !== oneOfActive) continue;
    const fighter = fightersOf(state, playerId).find(
      entry => String(entry.id) === String(fighterId),
    );
    if (!fighter) continue;
    const ui = runUi(state, playerId, { selectedFighterId: fighterId });
    // вес — по роли бойца: тело получит свой набор, когда это включит M6; пока `weightsOf` отдаёт то же
    const fighterWeights = weightsOf == null ? weights : weightsOf(fighter);
    const range = effectiveAttackRange(fighter);
    // позиция тела: помощник — это в первую очередь перекрытие прохода к герою, а не «ещё один стрелок»;
    // хрупкому телу (2–3 hp) стоять под чужими стволами незачем. Герой ведёт себя как раньше
    const body = String(fighter.type) !== 'hero';
    const fragile = body && (Number(fighter.currentHp) || 0) <= BODY_HARDY;
    // «Тело — якорь для героя»: обмен местами у Дороти бесплатный и достаёт через всю карту, поэтому
    // помощник, ушедший вперёд, ценен ещё и как **место, куда прыгнет герой** (m00944, профиль `anchor`).
    // Признак дешёвый — сокращение дистанции до врага: полная цена клетки (`cellPlacementWeight`) звала
    // BFS на каждом узле поиска и растягивала партию до минут.
    const anchorPower = body ? Math.max(0, Number(fighterWeights?.anchor) || 0) : 0;
    const anchorFrom =
      anchorPower > 0
        ? fightersOf(state, playerId).find(
            entry => entry.type === 'hero' && entry.currentPosition != null,
          )
        : null;
    const anchorHere =
      anchorFrom == null
        ? 0
        : distanceToNearestEnemy(state, playerId, anchorFrom.currentPosition);
    // перекрытие считаем **приростом**: шаг в проход стоит премии, а перетаптывание между равными
    // клетками прохода — ничего (иначе помощник кружил по коридору весь ход)
    // `skip: fighter.id` — иначе ценность перекрытия у **занятой** клетки нулевая: `guardValue` считает
    // прирост пути, ставя тело на пустое место, а своё тело уже стоит. С `skip` клетка оценивается так,
    // как будто тело на неё только встаёт, — это и есть ценность текущей стены
    const guardHere = body
      ? guardValue(state, playerId, fighter.currentPosition, { skip: fighter.id })
      : 0;
    // та же клетка, но по чужому герою: тело на его маршруте к дешёвым бойцам стоит отдельной премии
    const foeRouteHere = body ? routeBlockValue(state, playerId, fighter.currentPosition) : 0;
    wallGuard = Math.max(wallGuard, guardHere);
    wallRoute = Math.max(wallRoute, foeRouteHere);
    // занятые клетки: на занятой клетке боец стоит только во время прохода, и с неё обязан уйти шагом
    const takenCells = occupiedCellIds(state, fighter.id);
    // тело встаёт в проход только когда герою что-то грозит и тратить бойцу нечего: иначе помощник
    // перекрывает путь вместо боя, бой не начинается и партия тянется (m02668). Порог 5 проверен и отменён
    // (m00354): партии становились длиннее на треть, победы не росли — турят все тела, а не только духи
    const guardWanted =
      body &&
      guardHere <= 0 &&
      reachFrom(state, playerId, fighter.currentPosition, range) === 0 &&
      heroDanger(state, playerId) > 0;
    // приговорённый важный помощник (Амат при 2–3 hp, ворона) уходит в тыл: пока он жив, работает механика
    // пака, а стоящий под ударом он её теряет (`.docs/bot-strategies.md`, «Беречь Амат»)
    const fleeing =
      body &&
      (Number(fighter.currentHp) || 0) <= BODY_HARDY &&
      assistantImportance(playerOf(state, playerId)?.heroId, fighter.group) >= BODY_KEY;
    // теснота вокруг чужого героя считается один раз на бойца: клетка сравнивается с текущим полем
    const foeRoomNow = foeRoomValue(state, playerId, null, { skip: fighter.id });

    // что уже достигнуто **за ход**: начало первого маневра этого хода и все клетки, куда боец успел
    // встать. Один раз за ход фиксируем, дальше берём из памяти: окно движок переоткрывает на каждом шаге
    if (!seenState.has(fighter)) {
      seenState.set(fighter, {
        origin: movement.origins?.[String(fighterId)] ?? fighter.currentPosition,
        visited: (movement.moves ?? [])
          .filter(move => String(move.fighterId) === String(fighterId))
          .map(move => Number(move.to)),
      });
    }
    const seen = seenState.get(fighter);
    const best = [seen.origin, ...seen.visited].reduce(
      (value, cellId) => Math.min(value, distanceToNearestEnemy(state, playerId, cellId)),
      Infinity,
    );
    const inRange = best <= range;

    // выгодная позиция: по нам не достают, а мы оттуда бьём (или стоим на своей стихии)
    const here = fighter.currentPosition;
    const hereThreat = threatenedBy(state, playerId, here);
    let awaySteps = 0;
    if (
      (hereThreat === 0 && reachFrom(state, playerId, here, range) > 0) ||
      onAffinity(state, here, affinity)
    ) {
      holdHere = true;
    }

    const cells = [];
    for (const cellId of ui.highlightedCellIds ?? []) {
      const cell = Number(cellId);
      const distance = distanceToNearestEnemy(state, playerId, cell);
      const improves = !inRange && distance <= range;
      // выйти из-под удара: сейчас по нам достают, а с новой клетки — уже нет, и мы оттуда бьём.
      // Считаются **все** враги, а не ближайший: иначе бот кайтит помощника с дальностью 1 и
      // подставляется под героя с дальностью 3 (на этом поиск и зацикливался).
      // Без карт (`starving`) уходить можно и вне своей дистанции — бить всё равно нечем.
      const away = isEscapeStep({
        improves,
        threatenedNow: hereThreat,
        threatenedThere: threatenedBy(state, playerId, cell),
        reachThere: reachFrom(state, playerId, cell, range),
        distance,
        best,
        starving,
      });
      const closer = !inRange && !improves && !away && distance < best;
      const kind = improves ? 'step' : away ? 'away' : closer ? 'closer' : 'idle';
      // после своего удара в этом же ходу сближение дешевле: размен уже начат, догонять важнее,
      // чем отходить (ген `actionSecond`) — иначе бот бьёт и уходит вместо продолжения
      const pursuit =
        kind === 'closer' && afterCard
          ? 1 - Math.max(0, Math.min(0.9, gene('actionsecond', Number(weights?.actionSecond) || 0)))
          : 1;
      // перекрытие — только «занять проход», а не «перекладывать тело по коридору»: если боец уже
      // перекрывает путь, премии больше нет (иначе помощник кружит, партия не движется — m02668)
      const guardGain = guardWanted
        ? Math.max(0, guardValue(state, playerId, cell) - guardHere)
        : 0;
      // «шаг в никуда» на клетку, где боец уже был в этом окне, — это те же качели: назад-вперёд
      // бюджет не тратит (радиус считается от истока), и партия зацикливалась на двух клетках.
      const revisits = kind === 'idle' && (seen.visited.includes(cell) || cell === seen.origin);
      // Шаг на занятую клетку — это проход сквозь бойца. В обычном перемещении движок его не даёт,
      // а в эффекте «сквозь врагов» (`throughEnemies`) он обязателен: без него карта не проходит через
      // строй и не накладывает статус. Повторный заход в ту же занятую клетку запрещён (петля).
      const occupiedAhead = takenCells.has(String(cell));
      const transitBack = occupiedAhead && seen.visited.includes(cell);
      const transitWanted = movement?.throughEnemies === true;
      const noProgress = revisits || transitBack || (occupiedAhead && !transitWanted);
      // Проход сквозь врага ценен сам по себе, когда перемещение накладывает на пройденных статус,
      // урон или лечит: без этого вес шага на занятую клетку нулевой (шаг «в никуда»). Уже висящий
      // статус повторно не оплачиваем.
      const passWorth =
        passValueOn && occupiedAhead
          ? enemiesOf(state, playerId)
              .filter(foe => String(foe.currentPosition) === String(cell))
              .reduce(
                (sum, foe) =>
                  sum +
                  passDamage +
                  passHeal +
                  (passStatus !== '' && !hasStatus(foe, passStatus)
                    ? passStatusWorth(passStatus, foe)
                    : 0),
                0,
              )
          : 0;
      // опасная дистанция (п. 7): шаг в контакт, из которого не бьём, — а враг оттуда достаёт
      const contactNoAttack =
        !body &&
        lastAction &&
        clockOk &&
        kind !== 'step' &&
        kind !== 'away' &&
        reachFrom(state, playerId, cell, range) === 0 &&
        threatenedBy(state, playerId, cell) > 0;
      // своя стихия под ногами: шаг на неё не сокращает дистанцию, но у паков на своей земле играют
      // карты («Мстительный джинн» на лаве), поэтому такая клетка не считается топтанием
      const ownGround = onAffinity(state, cell, affinity);
      // пачка: сколько своих тел уже стоит вплотную к клетке (область соперника снимает их разом)
      const crowd = body ? clusterAt(state, playerId, cell, fighter.id) : 0;
      // увести тело туда, где герою было бы лучше, — это вложение в обмен: прыжок бесплатен
      const anchor =
        anchorFrom == null ? 0 : anchorPower * Math.max(0, anchorHere - distance);
      let weight = noProgress
        ? 0
        : movementWeight(fighterWeights, {
            kind,
            // сколько врагов в области моих карт: клетка в такой области бьёт по площади (M7c)
            area: areaFoes,
            affinity: ownGround,
            guard: guardGain,
            cluster: crowd,
            exposed: fragile ? exposureValue(state, playerId, cell) : 0,
            noAttack: contactNoAttack,
            // чужая стихия: встать туда, где играет соперник, и перекрыть ему выгодную клетку
            foeTerrain: onAffinity(state, cell, foeAffinity) && !ownGround,
            // перекрыть кратчайший путь чужого героя к моему дешёвому бойцу (п. 2 «б»)
            foeRoute: body ? routeBlockValue(state, playerId, cell) : 0,
            // закрыть выход из тупика чужому герою (п. 8) — шаг ценится приростом тесноты
            foeRoom: Math.max(
              0,
              foeRoomNow - foeRoomValue(state, playerId, cell, { skip: fighter.id }),
            ),
            // отход в тыл приговорённому важному помощнику
            flee: fleeing ? rearValue(state, playerId, fighter.currentPosition, cell) : 0,
          }) *
          pursuit;

      // Подготовка под карту из руки (`handSetup`, «собрать пару заранее»): клетка, после которой условие
      // карты (свой рядом, своя область, земля цели) выполнится, стоит премии. Считается только шагу, у
      // которого уже есть цена: «шаг в никуда» по-прежнему не предлагается (m02668). Ответ — по бойцу и
      // клетке, поэтому мемо на окно: `handSetupBonus` разбирает правила карт руки
      if (weight > 0) {
        const key = `${fighter.id}:${cell}`;
        if (!setupMemo.has(key)) {
          setupMemo.set(key, handSetupBonus(state, playerId, fighter, cell, fighterWeights));
        }
        weight += setupMemo.get(key);
      }
      // Стык земель (`junctionValue`, Ева): умереть на многоцветной клетке выгодно — возврат откроет
      // выбор области. Надбавка — та же, что у переноса (`cellPlacementWeight`), и только герою
      if (weight > 0 && !body && heroReturns) {
        const terrains = nodeAllTerrains(nodesById.get(String(cell))).length;
        weight += Math.max(0, Number(fighterWeights?.junctionValue) || 0) *
          Math.min(2, Math.max(0, terrains - 1));
      }

      if (weight > 0 && !body) weight *= stillFactor;
      if (weight > 0) weight += anchor;
      if (!noProgress) weight += passWorth;
      if (weight > 0) usefulStep = true;
      if (kind === 'away' && weight > 0) {
        // отход реально предложен — считаем его бойцу: следующий в этом же ходу будет стоить копейки
        awaySteps += 1;
        if (!seen.visited.includes(cell)) seen.visited.push(cell);
      }
      cells.push({
        kind,
        gain: guardGain,
        ground: ownGround,
        pass: passWorth > 0,
        weight,
        action: {
          type: 'PICK',
          kind: 'cell',
          id: cell,
          fighterId: fighter.id,
        },
      });
    }

    // шаг «в никуда» без прироста перекрытия не предлагаем: это не ход, а топтание на месте, и именно оно
    // раздувало перечисление (m02668). Из клеток с приростом оставляем лучшие `IDLE_GUARD_CELLS`
    const idle = cells
      .filter(entry => entry.kind === 'idle' && entry.gain > 0)
      .sort((left, right) => right.weight - left.weight)
      .slice(0, IDLE_GUARD_CELLS);
    // встать на свою стихию — отдельное ведро: перекрытия тут нет, но у паков на своей земле играют
    // карты, и без этого шаг на лаву рядом с врагом (дистанция не меняется) не предлагался вообще.
    // Только герой и только под карту в руке: без карты такой шаг — то же топтание, а лишние варианты
    // стоили хода и времени планировщика (замер m00354)
    const ground =
      body || handGround.size === 0
        ? []
        : cells
            .filter(
              entry =>
                entry.kind === 'idle' &&
                !(entry.gain > 0) &&
                entry.ground &&
                terrainsOf(state, entry.action.id).some(terrain => handGround.has(terrain)),
            )
            .sort((left, right) => right.weight - left.weight)
            .slice(0, IDLE_GROUND_CELLS);
    for (const entry of cells) {
      if (entry.kind !== 'idle' || entry.pass) {
        options.push({ weight: entry.weight, action: entry.action });
      }
    }
    for (const entry of idle) options.push({ weight: entry.weight, action: entry.action });
    for (const entry of ground) options.push({ weight: entry.weight, action: entry.action });
    // ход всё равно обязан быть: если кроме «топтания» движок ничего не подсветил, предлагаем лучшую из
    // этих клеток — иначе окно остаётся без вариантов и партия встаёт (на этом матрица дала deadlock)
    if (options.length === 0 && cells.length > 0) {
      const fallback = cells.reduce((leader, entry) =>
        entry.weight > leader.weight ? entry : leader,
      );
      options.push({ weight: Math.max(fallback.weight, 0), action: fallback.action });
    }
  }

  // завершить перемещение можно всегда; держать место в пачке своих — плохо (область соперника снимает
  // всех разом), поэтому штраф берём по худшему телу на поле
  if (runUi(state, playerId).controls?.ok?.enabled) {
    const crowdedHere = Math.max(
      0,
      ...fightersOf(state, playerId)
        .filter(entry => String(entry.type) !== 'hero' && entry.currentPosition != null)
        .map(entry => clusterAt(state, playerId, entry.currentPosition, entry.id)),
    );
    options.push({
      weight: holdWeight(weights, {
        useful: usefulStep,
        good: holdHere,
        cluster: crowdedHere,
        guard: wallGuard,
        foeRoute: wallRoute,
      }),
      action: { type: 'UI_OK' },
    });
  }

  // усиление движения: карта с бонусом расширяет радиус (`SET_MOVEMENT bonus`, `shared/phases/movement.js`).
  // **Последнее, на что тратят карты** (правило владельца): это исключение, а не правило. Предлагается
  // только сбросом того, что и так уйдёт, — карта без живого бойца или самая слабая в переполненной руке.
  // Карты-эффекты не тратятся никогда, пока их боец жив: их свойства — ресурс комбинации («Золотая
  // шапка» — это ход на 4 клетки сквозь врагов, а не +3 к шагу). «Нет другого пути» сюда не входит:
  // бот дойдёт шагами или подождёт сближения — карты на дорогу не тратятся.
  if (boostIds.length > 0) {
    const hand = playerCards(state, playerId);
    const economy = handContext(state, playerId);
    const worthOf = card => {
      const full = cardById(card.id) ?? card;
      const promise = cardPromise(full, state, playerId, { context: economy });
      const effect = effectWorth(full, state, playerId, { context: economy });
      return Math.max(
        0,
        (Number(promise?.worth) || 0) + (Number(effect?.value) || 0),
        card.value != null ? Number(card.value) || 0 : 0,
      );
    };
    const worths = new Map(
      hand.map(card => [String(card.instanceId ?? card.id), worthOf(card)]),
    );
    const overLimit = economy.hand >= economy.limit;
    const minWorth = Math.min(...worths.values(), 0);
    for (const cardId of boostIds) {
      const card = hand.find(entry => String(entry.instanceId ?? entry.id) === String(cardId));
      if (!card) continue;
      const worth = worths.get(String(cardId)) ?? 0;
      // карта без живого бойца всё равно уйдёт; в переполненной руке усиление берёт только самую слабую
      const dead = !hasFighterForCard(state, playerId, card);
      const weakest = overLimit && worth <= minWorth + 0.05;
      const forced = dead || (String(card.type) !== 'effect' && weakest);
      if (!forced) continue;
      // сброс бесплатный: карта всё равно ушла бы, поэтому её польза в цену не входит
      const weight = boostWeight({ bonus: card.bonus, combat: 0, ranged: foeRanged });
      if (weight <= 0) continue;
      options.push({
        weight,
        action: { type: 'PICK', kind: 'card', id: String(cardId) },
      });
    }
  }

  return options;
};

/**
 * Политики, которые выбирают действие **поиском** (`bot/play/search.js`): варианты перечисляются жадно,
 * а решение принимает поиск. Отличаются оценкой листа (`net`, `matchup`, `plain`, `position`).
 */
export const SEARCH_POLICIES = new Set([
  'search',
  'spair',
  'srep',
  'sdedup',
  'sworld',
  'net',
  'matchup',
  'plain',
  'position',
  'turn',
]);

/**
 * Политики, которые решают **ход целиком** (`bot/play/plan.js`): варианты — цепочки своих действий до
 * конца хода. Вне своего хода (защита в чужом бою) планировать нечего, и такая политика играет как
 * `search` — решение принимает поиск.
 */
export const PLAN_POLICIES = new Set(['chain']);

/**
 * Политика, которой **перечисляются** варианты игры: она расставляет веса, а решение потом принимает
 * поиск или планировщик. Одна на рантайм и замеры — это условие честности: вес варианта и его порядок
 * должны быть одни и те же в браузере (`bot/play/ai.js`) и в прогонах (`bot/play/duel.js`).
 */
export const PROPOSER_POLICY = 'trade';

/**
 * Кем перечисляются варианты для политики `policy`: своя политика, если она сама расставляет веса
 * (`greedy`, `trade`, …), иначе — предлагатель рантайма. Так перечисление в браузере и в прогонах
 * совпадает.
 */
export const proposalPolicy = policy =>
  SEARCH_POLICIES.has(policy) || PLAN_POLICIES.has(policy) ? PROPOSER_POLICY : policy;

/**
 * Пустая рука при живой колоде: единственное действие, которое возвращает карту, — клик по колоде, а он же
 * объявляет перемещение (`shared/phases/choose.js: startMovement`). Поэтому в такой ситуации пас и шаг
 * не дают ничего, а добор даёт карту в руку — ту самую, которой бот закроется в чужой ход. Владелец
 * видел, как бот показывает всем пустую руку при картах в колоде и получает гарантированный урон
 * (m00010, п.5/7), поэтому здесь правило, а не вес: поиск иначе вправе предпочесть пас.
 */
export const forcedDraw = (state, playerId, options) => {
  const player = playerOf(state, playerId);
  if (player == null) return null;
  if (String(state?.turn?.playerId) !== String(playerId)) return null;
  if (remainingActions(state) <= 0 || state.action || state.effect) return null;
  if ((player.hand?.cards?.length ?? 0) > 0) return null;
  if ((player.deck?.cards?.length ?? 0) === 0) return null;
  const draw = options.find(entry => entry.action?.type === 'PICK' && entry.action.kind === 'deck');
  return draw == null ? null : [{ ...draw, weight: 1 }];
};

/**
 * Ценность карты **на сброс**: чем она больше, тем меньше её хочется отдать. Раньше фаза `handLimit`
 * перечислялась общим ходом, и бот выкидывал **сильнейшую** карту: вес атаки тем выше, чем сильнее
 * карта, — обратный порядок (замечание владельца: «скидывает карты атаки, которыми надо бить»,
 * `game_mx0fkuc1_44w11w`).
 */
const discardKeepScore = (
  card,
  { promise, effect, potential = 0, defenseStock, hybridFlex = 1, dead = false, disposal = 0 },
) => {
  const type = String(card?.type ?? '');
  const value = Math.max(0, Number(card?.value) || 0);
  const bonus = Math.max(0, Number(card?.bonus) || 0);
  // карта боя — это удар или защита; эффект без текущей пользы дешевле любой карты боя того же числа
  let keep = value + bonus * 0.5;
  if (type === 'defense') keep += 3;
  if (type === 'attack') keep += 1;
  if (type === 'hybrid') keep += 1.5 * Math.max(0, Number(hybridFlex) || 0);
  keep += Math.max(0, Number(promise?.worth) || 0);
  keep += Math.max(0, Number(effect?.value) || 0);
  // карта, чьё условие пока не выполнено, но близко: её копят под комбинацию, а не сбрасывают первой
  keep += Math.max(0, Number(potential) || 0);
  // последний щит не выбрасывают: без него герой ловит весь урон следующего хода
  if ((type === 'defense' || type === 'hybrid') && Number(defenseStock) <= 1) keep += KEEP_DEFENSE;
  // мёртвая карта (боец, к которому она привязана, погиб) сбрасывается первой (M7)
  if (dead) keep *= Math.max(0.05, 1 - Math.max(0, Number(disposal) || 0));
  return keep;
};

/**
 * Сброс руки: предлагаем **самые дешёвые** карты, остальные получают вес 0 и в поиск не попадают.
 * Так бот не выкидывает козырь ради того, чтобы влезть в лимит, и не остаётся без атаки на следующем
 * ходу (из-за этого Дороти «ходила» добором и обменом вместо удара по воронам).
 */
const handLimitActions = (state, playerId, economy, weights = null) => {
  const cards = playerCards(state, playerId);
  const disposal = Math.max(0, Number(weights?.deadCardDisposal) || 0);
  const hybridFlex = Number(weights?.hybridFlex ?? 1);
  const scored = (runUi(state, playerId).playableCardIds ?? [])
    .map(id => {
      const card = cards.find(entry => String(entry.instanceId ?? entry.id) === String(id));
      if (!card) return null;
      const group = String(cardById(card.id)?.fighter ?? '');
      return {
        id,
        keep: discardKeepScore(card, {
          promise: cardPromise(card, state, playerId, { context: economy }),
          effect: effectWorth(card, state, playerId, { context: economy }),
          potential: cardPotential(card, state, playerId, { context: economy }),
          defenseStock: Number(economy.defenses) + Number(economy.deckDefenses),
          hybridFlex,
          disposal,
          // привязка к группе, которой на поле не осталось: карта мертва
          dead: group !== '' && aliveSiblings(state, playerId, group) === 0,
        }),
      };
    })
    .filter(Boolean);
  if (scored.length === 0) return [];

  const cheapest = Math.min(...scored.map(entry => entry.keep));
  return scored.map(entry => ({
    weight: entry.keep <= cheapest + 1e-9 ? 1 : 0,
    action: { type: 'PICK', kind: 'card', id: entry.id },
  }));
};

/**
 * **Щит, купленный сбросом карты** (`barrierTrade`, Снежная королева). «Хрустальный барьер» открывает в
 * бою окно `SET_COMBAT { op: 'choice', effect: 'discard' }`: сбросить карту из руки — значение карты
 * станет 4. Раньше это окно оценивало только цену карты, а прирост числа боя в решение не входил вовсе:
 * щит был бесплатным и невидимым. Ген задаёт, сколько веса стоит единица значения боя, — при
 * `barrierTrade` 1,5 и щите +2 карта дешевеет на 3, и сильную бот придержит, а слабую отдаст.
 *
 * Щит читается из правил самой карты, открывшей окно (`picked` → `SET_COMBAT { op: 'value' }`), а не из
 * id: так же работает любая будущая карта с этим механизмом. При `barrierTrade = 0` — ноль.
 */
export const combatDiscardShield = (state, playerId, weights) => {
  const power = Math.max(0, Number(weights?.barrierTrade) || 0);
  const combat = state.combat;
  const choice = combat?.choice;
  if (power <= 0 || choice == null || choice.effect !== 'discard') return 0;
  if (String(choice.playerId) !== String(playerId)) return 0;
  const mine = String(combat.attackerPlayerId) === String(playerId);
  const played = mine ? combat.attackCard : combat.defenseCard;
  const definition = cardById(played?.id ?? String(played ?? ''));
  const rules = definition?.rules ?? [];
  // окно узнаётся по правилу, которое его открыло: писать это в ген нельзя, механика — свойство карты
  const opens = rules.some(rule =>
    (rule.then ?? []).some(
      action => action.action === 'SET_COMBAT' && action.op === 'choice' && action.effect === 'discard',
    ),
  );
  if (!opens) return 0;

  const field = mine ? Number(combat.attackValue) || 0 : Number(combat.defenseValue) || 0;
  let shield = 0;
  for (const rule of rules) {
    if (rule.moment !== 'picked') continue;
    for (const action of rule.then ?? []) {
      if (action.action !== 'SET_COMBAT' || action.op !== 'value') continue;
      const to = Number(action.to);
      const delta = Number(action.delta);
      // `to` — «значение станет N», `delta` — «прибавить N»: и то и другое — щит, купленный картой
      const gain = Number.isFinite(to)
        ? Math.max(0, to - field)
        : Number.isFinite(delta)
          ? Math.max(0, delta)
          : 0;
      shield = Math.max(shield, gain);
    }
  }

  return power * shield;
};

export const actionsFor = (
  state,
  playerId,
  { policy = 'random', style = 2, skipAllowed = false, matchupProbe = null } = {},
) => {
  // `search`, `net`, `matchup`, `plain` и `position` — поиск; отличаются оценкой листа.
  // `chain` — планировщик хода (`bot/play/plan.js`): варианты перечисляются так же, а решение — цепочка.
  const planning = PLAN_POLICIES.has(policy);
  const searching = SEARCH_POLICIES.has(policy) || planning;
  // Перечисление — **одно на рантайм и замеры** (`proposalPolicy`): у поиска и планировщика веса
  // вариантов задаёт предлагатель рантайма (`trade`), а решение принимают они сами.
  const options = enumerateActions(state, playerId, {
    policy: proposalPolicy(policy),
    style,
    skipAllowed,
    matchupProbe,
  });
  /**
   * Перебор руки: карта сверх лимита всё равно уйдёт в сброс в конце хода, поэтому сыграть её — дешевле,
   * чем потерять. Надбавка к игре карты растёт с излишком; лишние карты тратятся на атаку, эффект или
   * шаг с ударом, а не сбрасываются впустую. Это и есть «ширина руки»: против Снежной лимит падает до 5,
   * и бот начинает разгружать руку делом.
   */
  const me = playerOf(state, playerId);
  const surplus = Math.max(
    0,
    (me?.hand?.cards ?? []).length -
    Number(me?.handLimit ?? me?.limitHand ?? 0),
  );
  if (surplus > 0 && Number(gene('overflow', 1)) > 0) {
    // против давления на руку сброс излишка ещё дороже: карта уйдёт в сброс не только по лимиту
    const pressure = Number(threatOf(state, playerId)?.handPressure) || 0;
    const factor = 1 + CARD_OVERFLOW_BONUS * surplus * (1 + pressure);
    for (const entry of options) {
      if (entry.action?.kind !== 'card') continue;
      entry.weight = (Number(entry.weight) || 0) * factor;
    }
  }
  // пустая рука при живой колоде — добор, а не пас (правило владельца, m00010 п.5/7)
  const forced = forcedDraw(state, playerId, options);
  if (forced != null) return forced;
  if (!searching) return options;

  // поиск перебирает только те действия, которые политика действительно предлагает: вес 0 значит
  // «не предлагаем» (шаг в никуда, добор на пустой колоде), иначе поиск находил бы топтание выгодным
  const offered = options.filter(entry => entry.weight > 0);
  const candidates = offered.length > 0 ? offered : options;
  const entries = candidates.map(entry => ({ action: entry.action, weight: entry.weight }));

  // План на ход: лучшая цепочка своих действий до конца хода. `null` — планировать нечего (не мой ход:
  // защита в чужом бою), тогда решение принимает поиск, как раньше.
  if (planning) {
    const plan = turnPlan(state, playerId, entries, planBudget());
    if (plan?.action != null) {
      const chosen = JSON.stringify(plan.action);
      const rows = new Map((plan.rows ?? []).map(row => [row.key, row]));
      return options.map(entry => {
        const key = JSON.stringify(entry.action);
        const row = rows.get(key);
        return {
          ...entry,
          weight: key === chosen ? 1 : 0,
          value: row == null ? 0 : row.mean,
          plan: row?.plan?.length ?? 0,
        };
      });
    }
  }

  // `net` — тот же поиск, но с оценкой листа из обученной модели (`bot/play/value.js`), `matchup` — её
  // проекцией на пару «мой герой против этого соперника» (`bot/play/matchups.js`), `plain` — прежней
  // ручной формулой (§16) для замера вклада ресурса, помощников и покоя (§21)
  const budget = { ...searchBudget() };
  if (policy === 'net' || policy === 'matchup' || policy === 'plain' || policy === 'position')
    budget.evaluation = policy;
  /**
   * `spair` — тот же поиск, но решение корня уточняется **парной переоценкой** (§52): раскрытые варианты
   * считаются в одних и тех же мирах (`bot/play/search.js: paired`). Отдельная политика, а не переменная
   * среды, нужна для честного матча «с механизмом против без»: настройка среды задала бы её **обеим**
   * сторонам партии, и сравнивать было бы нечего.
   */
  if (policy === 'spair' && budget.paired <= 0) budget.paired = 8;
  /**
   * `srep` — тот же поиск с **кэшем повторных миров** (§53): разные ходы корня часто ведут в одно и то же
   * состояние (замер: 49% доигрываний корня — повтор), и доигрывать его второй раз незачем. Отдельное имя
   * по той же причине, что у `spair`: переменная среды задала бы кэш обеим сторонам матча.
   */
  if (policy === 'srep') budget.repeat = true;
  /**
   * `sdedup` — поиск, который **схлопывает варианты, ведущие в одно состояние** (§53): у копий не
   * появляется отдельного узла корня, и визиты не делятся между неразличимыми записями.
   */
  if (policy === 'sdedup') budget.dedup = true;
  /**
   * `sworld` — поиск на **пуле миров** (§54): миры набираются один раз на решение и берутся по кругу,
   * поэтому разница между вариантами не тонет в разнице чужих рук. Каждое доигрывание свежее — в
   * отличие от кэша оценок (§53), который врал статистикой.
   */
  if (policy === 'sworld' && !(Number(budget.worldPool) > 0)) budget.worldPool = 8;
  // `turn` — тот же поиск, но лист ставится на границе хода: доигрываем свой ход целиком и ответ
  // соперника, а не первые `depth` шагов (`bot/play/search.js: rolloutScore`)
  if (policy === 'turn') {
    budget.turnEnd = true;
    budget.replyTurn = true;
    budget.depth = Math.max(budget.depth, 24);
  }

  const decision = searchAction(state, playerId, entries, budget);
  if (decision?.action == null) return options;

  const chosen = JSON.stringify(decision.action);
  // доли доигрываний отдаются наружу вместе с вариантами: это то же решение, что сыграла партия,
  // а не его повторный пересчёт
  const visits = new Map((decision.rows ?? []).map(row => [row.key, row.visits]));
  // средняя оценка варианта у корня поиска (`rows[].mean`) — это **ценность действия**, а не только
  // «сколько его перебирали»
  const values = new Map((decision.rows ?? []).map(row => [row.key, row.mean]));
  return options.map(entry => {
    const key = JSON.stringify(entry.action);
    return {
      ...entry,
      weight: key === chosen ? 1 : 0,
      visits: Number(visits.get(key) ?? 0),
      value: values.has(key) ? Number(values.get(key)) : 0,
    };
  });
};

/**
 * Перечисление легальных действий с весов политики: перечисление — задача движка, выбор из него —
 * задача политики (`bot/play/policy.js`). Ситуация для политики собирается из **открытых** данных: своя рука
 * (`hand`), есть ли из чего добирать (`canDraw`), запас колоды (`fuel`), здоровье и тип чужих бойцов.
 *
 * §48: кэш перечисления по объекту состояния **пробовали и убрали** — замер на тех же сидах
 * (`.workbuddy/search-bench.mjs`, 4 прогона на режим, мс на решение) дал с кэшем 22,3–26,1 против
 * 20,1–23,7 без него, то есть кэш **вредит**: перечисление вызывается на состоянии дважды (корень), но
 * накладные расходы `WeakMap` + `Map` на каждое из тысяч состояний доигрывания дороже самого повтора.
 * Поэтому кэша здесь нет — это записанный результат, а не забытая оптимизация.
 */
const enumerateActions = (
  state,
  playerId,
  { policy = 'random', style = 2, skipAllowed = false, matchupProbe = null } = {},
) => {
  if (state.hook === 'gameStart') {
    // на расстановке от ситуации нужен только стиль и герой: веса и профиль живут в `placementWeight`
    return placementActions(state, playerId, weightsFor(policy, { style, heroId: heroIdOfState(state, playerId) }), fighter =>
      weightsFor(policy, {
        style,
        heroId: heroIdOfState(state, playerId),
        fighterId: fighter.id,
        role: roleOf(fighter),
      }),
    );
  }

  // Итог битвы ждёт кнопки «Закрыть»: без неё действие не закончено и ход не передаётся — закрываем
  if (state.awaitingBattleClose != null) {
    return [{ weight: 1, action: { type: 'UI_CLOSE_BATTLE' } }];
  }

  const ownPlayer = playerOf(state, playerId);
  const situation = {
    style,
    // чей это ход: профиль героя (`bot/play/hero-profiles.js`) накладывается на веса политики по нему
    heroId: heroIdOfState(state, playerId),
    hand: playerCards(state, playerId).length,
    // лимит руки берётся у игрока: умение его понижает (у Снежной королевы до 5), а добор сверх лимита
    // в конце хода уходит в сброс — это та же сожжённая карта колоды (`drawWeight`, ген `choke`)
    handLimit: Number(ownPlayer?.handLimit ?? ownPlayer?.limitHand ?? 0),
    canDraw: canDrawCards(state, playerId),
    // запас колоды: она не перетасовывается, поэтому это число доборов до истощения
    fuel: deckSize(state, playerId),
    // запас колоды соперника — открытая информация (колода на столе), и это **часы партии**: у кого
    // колода кончится раньше, тот и получит истощение. По разнице запасов политика решает, тянуть
    // размен или давить (`trade`)
    rivalFuel: rivalDeckSize(state, playerId),
    // метки ресурса героя: сброс такой карты не трата, а вложение (осколки Снежной королевы)
    resourceTags: resourceTags(playerOf(state, playerId)?.heroId),
    // признак 'round' — это номер хода (`turn.index`, ходы считаются сквозь всю партию), а не `state.round`:
    // у движка `round` растёт раз в круг, а признак назван 'round' исторически (имя менять нельзя — на нём
    // обученные артефакты и тренер). Часы не только по колодам, но и по самой партии: на затянувшемся
    // ходу политика перестаёт откладывать бой (`tempo`, §43)
    round: Number(state.turn?.index) || 0,
    // действий осталось в этом ходу: первое и последнее действие стоят по-разному (`lastAction`, §43).
    // Движок умеет и больше двух (карты добавляют действия), поэтому берём число, а не флаг
    actionsLeft: remainingActions(state),
    // бой уже был в этой партии? `lastCombat` заполняется при закрытии боя — по нему видно, тянется ли
    // партия без боя (`deal`, §43)
    inFight: state.lastCombat != null,
  };
  // признаки M4: чужая рука, область героя, кто под ударом, плотность, выходы и узкие места
  Object.assign(situation, stateFeatures(state, playerId));
  // план Б без Тото (M8): тело с группой `toto` погибло — обмен недоступен, игра меняет характер
  situation.planB = planBOf(state, playerId);
  // матчап-признаки (M9): дальник у врага и заморозка своих
  situation.matchup = threatOf(state, playerId);
  // против соперника, который наказывает широкую руку, целимся ниже лимита: добор замолкает раньше,
  // и рука не переполняется к его ходу. Доза 0..1 задаёт, насколько близко к лимиту держаться
  if (situation.matchup?.handPressure > 0) {
    situation.handTarget = Math.max(
      2,
      Number(situation.handLimit) - 2 * situation.matchup.handPressure,
    );
  }
  /**
   * **Проба, а не поведение** (§91–§92): `matchupProbe` снимает слой множителей только для
   * контр-фактического замера (`bot/tools/gates.js --pair`); по умолчанию слой на месте.
   *
   * - `false` — снять слой целиком, как `BOT_GENE_MATCHUP=0`: `withMatchup` уходит, но `handTarget`
   *   (цель руки) остаётся, потому что гейт его тоже не снимает;
   * - `'threat'` — снять только четыре дозы-угрозы (`handPressure`/`swarm`/`heal`/`status`), оставив
   *   позиционные (дальник, заморозка). Вместе с дозами гасится и `handTarget`: он **та же ось** —
   *   цель руки считается по той же дозе давления и режет добор (`policy.js: chokeFactor`), поэтому в
   *   плече «только дозы» он оставил бы половину оси включённой и занизил бы её вклад (§92).
   */
  if (matchupProbe === false) situation.matchup = null;
  else if (matchupProbe === 'threat' && situation.matchup != null) {
    situation.matchup = {
      ...situation.matchup,
      handPressure: 0,
      swarm: 0,
      heal: 0,
      status: 0,
    };
    delete situation.handTarget;
  }
  const ui = runUi(state, playerId);
  // экономика руки считается один раз на решение: добор оценивается по тому, сколько карт влезает в лимит,
  // а зовётся это на каждую карту каждого перечисления (в том числе в доигрываниях поиска)
  const economy = handContext(state, playerId);
  // Риск отмены — вместе с экономикой: его читают обещания карт и умений (`cards.js: effectWorth`).
  // Раньше там стоял `gene('cancel', 0)` с дефолтом 0, то есть скидка не включалась никогда, пока не
  // выставят переменную среды, — хотя политика `cancel` (1) её уже оплачивает (§87)
  economy.cancelRisk =
    Number(weightsFor(proposalPolicy(policy), situation).cancel) > 0
      ? cancelRiskOf(state, playerId)
      : 0;
  // запас защит кладём в ситуацию: от него зависит вес атаки гибридом (`policy.js: stockFactor`)
  situation.defenseStock = economy.defenses + economy.deckDefenses;
  // Конец хода, рука сверх лимита: сбрасываем дешёвое, а не то, что сильнее бьёт. Общий перебор
  // давал обратный порядок — атака сильной карты тем выше, чем больше её число.
  if (ui.phase === 'handLimit') return handLimitActions(state, playerId, economy, weightsFor(policy, situation));
  const pickWeight = () => weightsFor(policy, situation).pick;
  /**
   * Вес клика по бойцу: чужой — оценка цели, свой — равно (`pick`). `attacker` включает выбор **своего**
   * атакующего, где свои не равны: полного посылают охотнее, важного помощника в размен не отдают
   * (`attackerWeight`, ген `attackers`). Флаг включается только в окне выбора атакующего: в окне выбора
   * цели или в окне свойства свои бойцы выбираются по делу, и «здоровее — охотнее» там неверно.
   */
  const fighterPickWeight = (weights, fighterId, { attacker = false } = {}) => {
    const found = fighterWithOwner(state, fighterId);
    if (!found) return weights.pick;
    if (String(found.player.id) === String(playerId)) {
      if (!attacker) return weights.pick;
      const owner = playerOf(state, playerId)?.heroId;
      return attackerWeight(weights, found.fighter, {
        importance: assistantImportance(owner, found.fighter.group),
      });
    }
    return targetWeight(found.fighter, weights, {
      importance: assistantImportance(found.player.heroId, found.fighter.group),
    });
  };
  /**
   * Вес клика по **своему** бойцу в окне способности: окно платит выбранным бойцом и что-то за это даёт
   * («Пламя преисподней» Ифрита — дух за дополнительное действие), поэтому вес = обычный клик плюс польза
   * минус цена по правилам `picked` этой способности. Ген `skillpick`; окна карт не трогаются — у них своя
   * цена (`cardPromise`/`optionWorth`), а чужой боец в окне оценивается как цель.
   */
  const skillPickWeight = (weights, targeting, fighterId) => {
    const base = fighterPickWeight(weights, fighterId);
    const power = gene('skillpick', weights?.skillpick ?? 1);
    if (!(power > 0)) return base;
    const found = fighterWithOwner(state, fighterId);
    if (found == null || String(found.player.id) !== String(playerId)) return base;
    const source = sourceDefinition(state, playerId, targeting?.source);
    if (source == null || String(playerOf(state, playerId)?.skill?.id) !== String(source.id)) {
      return base;
    }
    const worth = pickedCandidateWorth(source, { side: 'self', context: economy });
    if (!worth.known) return base;

    return Math.max(0.01, base + power * (worth.value - worth.cost));
  };
  /**
   * Вес варианта свойства: считаем, что вариант даёт и чем платит, по **своей** карте, открывшей окно.
   * Вариант, который тратит ресурс и ничего не приносит, получает нулевой вес и не предлагается
   * (а если такими оказались все — `pickWeighted` вернётся ко всему списку, окно не зависнет).
   *
   * `choice` — сам вариант: у окна «посмотрите руку противника и выберите карту» варианты — **чужие**
   * карты, и выбирать надо ту, что дороже сопернику, а не первую (`foecard`, Снежная королева). У окна
   * «посмотрите две верхние карты колоды и возьмите одну» («Суд молчит» Анубиса) варианты — свои карты
   * из колоды, и там тоже решает ценность карты, а не порядок в списке.
   */
  const optionPickWeight = (weights, choice) => {
    const source = state.targeting?.source ?? state.effect?.source ?? null;
    // Окно боя, где варианты — карты **своей** руки («Хрустальный барьер»): сброс покупает щит, поэтому
    // цена варианта — цена карты минус щит (`barrierTrade`), а не «клик по любому варианту»
    const shield =
      String(choice?.zone ?? '') === 'hand' ? combatDiscardShield(state, playerId, weights) : 0;
    if (shield > 0) {
      return Math.max(0.01, cardCostWeight({ bonus: choice?.bonus }, weights) - shield);
    }
    // экономика руки: вариант с добором при полной руке сжигает карту колоды, а не играет её
    const base = optionWeight(
      optionWorth(sourceDefinition(state, playerId, source), choice?.optionId, economy),
      weights,
    );
    const power = gene('foecard', Number(weights?.foecard) || 0);
    if (!(power > 0) || choice == null) return base;
    if (choice.value == null && choice.bonus == null) return base;
    const zone = String(choice.zone ?? '');
    const mine = String(choice.ownerId ?? '') === String(playerId);
    // чужая рука — выбить самую дорогую; своя колода — взять самую дорогую; сброс — вернуть самую
    // полезную («Обряд бальзамирования», M7b: раньше бралась первая, потому что зона не входила в список)
    if (!(zone === 'deck' && mine) && !(zone === 'hand' && !mine) && zone !== 'discard') return base;
    const worth = Math.max(0, Number(choice.value) || 0) + Math.max(0, Number(choice.bonus) || 0);

    return base * (1 + power * Math.min(1, worth / 8));
  };

  // окно вариантов свойства: свойства используем. Список вариантов берём из `ui.choices` (его отдаёт
  // фаза боя), а если его нет — из кандидатов самого окна (так окно эффектной карты видно в фазе хода).
  // Клик по варианту только **отмечает** его: выбор применяет общая кнопка (`UI_OK`), поэтому отмеченный
  // вариант подтверждаем — иначе бот отмечал бы его по кругу и свойство не срабатывало бы вовсе.
  // У окна на несколько целей кнопка доступна только с полным набором: остальные варианты добираем кликами.
  const optionWindow = state.targeting;
  const uiChoices = ui.choices ?? [];
  const optionCandidates =
    uiChoices.length > 0
      ? uiChoices
      : String(optionWindow?.playerId) === String(playerId) && optionWindow?.kind === 'options'
        ? (optionWindow.candidates ?? [])
        : [];
  const optionChoices = optionCandidates.filter(choice => !choice.disabled);
  if (optionChoices.length > 0) {
    const weights = weightsFor(policy, situation);
    const marked = targetingPicked(optionWindow);
    if (marked.length > 0 && targetingComplete(optionWindow)) {
      return [{ weight: pickWeight(), action: { type: 'UI_OK' } }];
    }
    const options = optionChoices
      .filter(choice => !marked.includes(String(choice.optionId)))
      .map(choice => ({
        weight: optionPickWeight(weights, choice),
        // в паузе боя карта из руки — это выбор карты (`kind: 'card'`), а окно вариантов свойства
        // по-прежнему отмечает вариант (`kind: 'option'`)
        action: {
          type: 'PICK',
          kind: state.combat?.choice && choice.zone === 'hand' ? 'card' : 'option',
          id: choice.optionId,
        },
      }));
    // без отметки общая кнопка — это отказ от необязательного свойства (или закрытие неполного набора):
    // его берём только в «осторожных» прогонах, а подтверждение готового выбора всегда доступно
    if (skipAllowed && ui.controls?.ok?.visible && ui.controls.ok.enabled) {
      options.push({ weight: pickWeight(), action: { type: 'UI_OK' } });
    }
    return options;
  }

  // окно выбора цели (способность или эффект карты)
  const targeting = state.targeting;
  if (targeting && String(targeting.playerId) === String(playerId)) {
    const weights = weightsFor(policy, situation);
    const marked = targetingPicked(targeting);
    // окно клеток, которое переносит бойца: свой — клетка как позиция, чужой — выселение под удар
    const moved = targeting.kind === 'cells' ? cellWindowFighter(state, playerId, targeting) : null;
    const mine = moved && String(moved.player.id) === String(playerId) ? moved.fighter : null;
    const foe = moved && mine == null ? moved.fighter : null;
    // обмен местами (умение Дороти, «Тото отвлекает»): цена одна на оба клика, решает «меняться ли»
    const swap =
      targeting.kind === 'fighters' ? swapPairOf(state, playerId, targeting, null) : null;
    // прирост позиции считается один раз на окно: у обмена фиксированная пара, а не «какой боец выбран»
    const swapWorth = swap ? swapDelta(state, playerId, weights, swap) : 0;
    // танковая часть и экстренный выход (M6): обмен не только «позиция», но и «кто примет удар»
    const swapTank = swap ? swapThreatWorth(state, playerId, weights, swap) : 0;
    // танковая пара (M11): тело впереди героя — к нему идут через Тото, а не к Дороти
    const swapPair = swap ? pairTankWorth(state, playerId, weights, swap) : 0;
    const swapGain = swapWorth + swapTank + swapPair;
    /** Отметка кандидата ключом окна: у клеток cellId, у вариантов optionId, иначе fighterId. */
    const candidateId = candidate =>
      String(
        targeting.kind === 'cells'
          ? candidate.cellId
          : targeting.kind === 'options'
            ? candidate.optionId
            : candidate.fighterId,
      );
    // набор собран: окно закрывает общая кнопка, кликать больше нечем
    if (targetingComplete(targeting) && ui.controls?.ok?.enabled !== false) {
      return [{ weight: weights.pick, action: { type: 'UI_OK' } }];
    }
    const options = (targeting.candidates ?? [])
      .filter(candidate => candidate.disabled !== true && !marked.includes(candidateId(candidate)))
      .map(candidate => ({
        weight:
          targeting.kind === 'fighters'
            ? swap
              ? swapWeight(weights, { delta: swapGain })
              : skillPickWeight(weights, targeting, candidate.fighterId) *
                sacrificeFactor(state, playerId, targeting, candidate.fighterId, weights)
            : targeting.kind === 'options'
              ? optionPickWeight(weights, candidate)
              : mine
                ? cellPlacementWeight(state, playerId, mine, candidate.cellId, weights)
                : foe
                  ? banishWeight(weights, {
                      value: banishValue(state, playerId, foe, candidate.cellId),
                    })
                  : weights.pick,
        action:
          targeting.kind === 'cells'
            ? { type: 'PICK', kind: 'cell', id: Number(candidate.cellId) }
            : targeting.kind === 'options'
              ? { type: 'PICK', kind: 'option', id: candidate.optionId }
              : { type: 'PICK', kind: 'fighter', id: candidate.fighterId },
      }));
    // отказ — легальный ход необязательного окна (кнопка «Завершить умение» у способности, «Закончить
    // эффект» у карты), а не «осторожный прогон»: без него бот не мог не обменяться и менял Дороти с
    // Тото каждый ход наугад — на этом её винрейт падал до нуля (m02680)
    if (targeting.required !== true) {
      // обмен без прироста позиции не делаем: у бесплатного обмена база равна весу отказа, и на нулевом
      // приросте бот менялся «наугад» каждый ход (Дороти с Тото топталась на месте вместо удара)
      const refuse = swap && swapGain <= 0 ? weights.pick * 2 : weights.pick;
      options.push({ weight: refuse, action: { type: 'UI_OK' } });
    }
    // «Пламя преисподней»: дух — плата за действие, и при двух духах один лишний — умение будет и
    // следующим ходом, а ход без лишнего действия уже потерян (правило владельца, m00010 п.5). Пропуск
    // остаётся при одном духе: он ещё тело на поле, а другого у Ифрита не появится.
    if (spareSpirit(state, targeting)) {
      for (const option of options) {
        if (option.action.type === 'UI_OK') option.weight = 0;
      }
    }
    return options;
  }

  // пауза перемещения от эффекта
  if (state.movement && String(state.movement.playerId) === String(playerId)) {
    // `afterCard` — этот ход уже потратил действие на карту: тогда сближение дешевле (ген `actionSecond`)
    const total = Number(state.turn?.actionsTotal) || 0;
    const left = remainingActions(state);
    return movementActions(state, playerId, state.movement, weightsFor(policy, situation), {
      afterCard: total > 0 && left < total,
      // роль бойца — для M6: тела получат свой набор (`BODY_GENES`), герой — свой
      weightsOf: fighter =>
        weightsFor(policy, { ...situation, fighterId: fighter.id, role: roleOf(fighter) }),
    });
  }

  // пауза выбора карты в бою (усиление, сброс): карту тратят, поэтому уходит самая дешёвая
  if (state.combat?.choice) {
    const weights = weightsFor(policy, situation);
    const hand = playerCards(state, playerId);
    /**
     * Своя польза карты в единицах оценки: обещание боя плюс польза эффекта. Она сгорает вместе с картой,
     * поэтому «отмену» и «добор» на усиление шага бот больше не сбрасывает (`cardCostWeight`, ген `stock`).
     * Цели здесь ещё нет — обещание считается без неё, это занижает ценность, но не завышает.
     */
    const ownWorth = card => {
      const promise = cardPromise(card, state, playerId, { context: economy });
      const effect = effectWorth(card, state, playerId, { context: economy });
      return Math.max(0, Number(promise?.worth) || 0) + Math.max(0, Number(effect?.value) || 0);
    };
    const options = (ui.playableCardIds ?? []).map(cardId => {
      const card = hand.find(entry => String(entry.instanceId ?? entry.id) === String(cardId));
      // сброс карты в бою даёт её бонус к атаке (M5c): «Град стрел» и подобные платят не только ценой
      // карты, но и прибавкой к числу — без этого выгода считалась нулевой и сбрасывали первую попавшуюся
      const bonusGain =
        Math.max(0, Number(card?.bonus) || 0) * (Number(weights?.cardValue) || 0);
      return {
        weight:
          cardCostWeight(card, weights, {
            fuels: fuelsResource(card, situation.resourceTags),
            own: ownWorth(card),
          }) + bonusGain,
        action: { type: 'PICK', kind: 'card', id: cardId },
      };
    });
    if (skipAllowed && ui.controls?.ok?.enabled) {
      options.push({ weight: weights.pick, action: { type: 'UI_OK' } });
    }
    return options;
  }

  // Фаза защиты: играем карту или пасуем. Пас пропускает весь урон, карта защиты почти всегда его
  // уменьшает, поэтому `greedy` карту предпочитает. Пас и карты предлагаются оба — иначе фаззинг
  // не доходил бы до защиты картой вовсе. Карты сравниваются по числу: закрыть ожидаемое число и не
  // переплачивать силой. Число объявленной карты скрыто до вскрытия (проекция отдаёт его только
  // владельцу), поэтому берём ожидание по остатку колоды соперника — подсчёт карт, а не подгляд.
  if (state.combat?.stage === 'defense' && !state.targeting) {
    const weights = weightsFor(policy, situation);
    const cards = playerCards(state, playerId);
    const threat = defenseThreat(state, playerId);
    // кого защищаем: у боя открыт `targetFighterId`. За обычное тело карту защиты не тратят — помощник
    // вернётся картой возврата, а карта уйдёт; исключение — важный помощник (Амат держит пелену, ворона
    // носит «Клёв в темноте»): у него ломается механика пака (решение владельца, m01732)
    const target =
      state.combat?.targetFighterId == null
        ? null
        : fighterWithOwner(state, state.combat.targetFighterId);
    const save = target
      ? {
          type: target.fighter.type,
          hp: Number(target.fighter.currentHp) || 0,
          important:
            String(target.fighter.type) === 'hero' ||
            assistantImportance(target.player.heroId, target.fighter.group) >= BODY_KEY,
          // ценность тела из набора (M6): сколько стоит потерять именно этого бойца
          value: bodyValueOf(state, target.player.id, target.fighter),
        }
      : null;
    // обещание карты считается только политикой, которая его оплачивает (`condition`): у эталонов
    // и у роллаута поиска ген нулевой, поэтому лишних проверок условий там нет
    const promised = weights.condition ? cardPromise : null;
    // своя отмена — не «ещё одна защита»: на удар без свойств её не тратят (`policy.js: defenseWeight`)
    const cancelsOf = cancelCardIds(playerOf(state, playerId)?.heroId);
    const options = (ui.playableCardIds ?? []).map(cardId => {
      const card = cards.find(entry => String(entry.instanceId ?? entry.id) === String(cardId));
      const promise = promised
        ? promised(card, state, playerId, { open: true, context: economy })
        : null;
      return {
        weight: defenseWeight(card, weights, {
          threat,
          strength: promise?.strength,
          save,
          cancels: cancelsOf.has(String(card?.id)),
          // послебоевые эффекты карты (M5b): обещание считается с ними, вес защиты — тоже
          promiseWorth: promise?.worth,
        }),
        action: { type: 'PICK', kind: 'card', id: cardId },
      };
    });
    if (ui.pickFighters) {
      for (const fighterId of ui.highlightedFighterIds ?? []) {
        options.push({
          weight: fighterPickWeight(weights, fighterId),
          action: { type: 'PICK', kind: 'fighter', id: fighterId },
        });
      }
    }
    if (ui.controls?.ok?.enabled) {
      // гейт паса (M7): смертельный удар пасовать нельзя — это не «сэкономить карту», а отдать бойца;
      // вес не обнуляется, чтобы действие оставалось легальным, но и не выигрывает у защиты
      const lethal = save != null && Number(threat) >= Number(save.hp);
      const passWeight = Number(weights.defendPass) || 0;
      options.push({ weight: lethal ? passWeight * 0.1 : passWeight, action: { type: 'UI_OK' } });
    }
    return options;
  }

  // выбор атакующего или цели: фаза сама говорит, ждёт ли она клика по бойцу (highlighted — кандидаты)
  if (state.combat && !state.targeting) {
    const weights = weightsFor(policy, situation);
    const options = ui.pickFighters
      ? (ui.highlightedFighterIds ?? []).map(fighterId => ({
          weight: fighterPickWeight(weights, fighterId, { attacker: true }),
          action: { type: 'PICK', kind: 'fighter', id: fighterId },
        }))
      : [];
    // цель могла быть выбрана движком сама — тогда остаётся ждать защиту
    if (options.length === 0 && ui.controls?.ok?.enabled) {
      options.push({ weight: weights.pick, action: { type: 'UI_OK' } });
    }
    return options;
  }

  // обычный ход: бой, перемещение, эффектная карта, сброс руки, конец действия.
  // Есть чем ударить — бьём; нечем — идём сближаться (объявление перемещения тянет за собой добор).
  // Карты атаки сравниваются между собой: сильная карта бьёт больнее, но добивать слабого врага
  // выгоднее той картой, которой ровно хватает (`weakness`), — сила сверх нужной сгорает вместе с картой.
  const cards = playerCards(state, playerId);
  const isAttackCard = cardId =>
    cards.some(
      card =>
        String(card.instanceId ?? card.id) === String(cardId) &&
        (card.type === 'attack' || card.type === 'hybrid'),
    );
  const playable = ui.playableCardIds ?? [];
  const weights = weightsFor(policy, { ...situation, canAttack: playable.some(isAttackCard) });
  const reachable = weakestReachable(state, playerId);
  const weakness = reachable?.hp ?? 0;
  const average = averageAttackStrength(state, playerId);
  // «Погребальный звон» — 6, пока Анубис не двигался; целью проверки служит самый слабый враг в
  // дистанции: правила вида «если боец оппонента на песке» без неё проверить нечем
  const promised = weights.condition ? cardPromise : null;

  // Кто ударит и чем рискует: здоровье **своего** атакующего (он известен — движок выбрал его до карты)
  // против ожидания чужой атаки, без подглядывания в чужую руку (`counting.js: expectedAttack`).
  // Раньше здесь стояло здоровье самого слабого **врага** (`reachable.hp`), то есть риск считался не по
  // тому бойцу — сравнение «переживу ли ответ» было бессмысленным.
  const attacker =
    state.combat?.attackerFighterId == null
      ? null
      : fighterWithOwner(state, state.combat.attackerFighterId);
  const attackerHp = attacker == null ? 0 : Number(attacker.fighter.currentHp) || 0;
  // Кто именно бьёт: помощник со слабой картой — приманка, и риск ответа за него считается иначе
  // (`policy.js: baitFactor`, ген `bait`). Важный помощник (Амат, ворона, Тото) приманкой не бывает:
  // на нём держится механика пака.
  const attackerType = attacker == null ? null : (attacker.fighter.type ?? null);
  const attackerImportant =
    attacker == null || String(attackerType) !== 'assistant'
      ? 0
      : assistantImportance(attacker.player.heroId, attacker.fighter.group);
  const counterThreat = expectedAttack(state, playerId);
  // Материал: своё здоровье против чужого. Нужен, чтобы считать **цену ранения** в общей шкале, а не
  // только «переживу ли удар»: размен, где я отдаю больше, чем забираю, плох даже без риска смерти.
  const material = {
    mine: ownHp(state, playerId),
    theirs: rivalHp(state, playerId),
  };
  // Карты соперника в руке — открытая величина (рука на столе) и второй ресурс размена: пустая рука
  // значит «ударил — и он не ответит картой», полная — «удар встретят». По этому числу политика `trade`
  // решает, давить сейчас или подождать, пока рука опустеет (`tradeCards`, §38).
  const rivalHand = enemyPlayersOf(state, playerId).reduce(
    (sum, player) => sum + (player.hand?.cards?.length ?? 0),
    0,
  );
  /**
   * Вероятность, что у соперника в руке есть отмена (`.docs/bot-strategies.md` п. 5): обещанная картой
   * польза гасится на неё. Считается только политикой, которая за обещание платит (`cancel` > 0) —
   * роллаут поиска и эталоны живут без этого подсчёта и без его цены.
   */
  const cancelRisk = (Number(weights.cancel) || 0) > 0 ? economy.cancelRisk : 0;
  // чип-урон против лечения: сила лечения соперника из досье × доза «лечит» — удар ниже этого почти пуст
  const foeHealPower =
    Math.max(
      0,
      ...enemyPlayersOf(state, playerId).map(player =>
          player?.heroId == null
            ? 0
            : Number(capabilitiesOf(String(player.heroId)).healPower) || 0,
        ),
    ) * (Number(threatOf(state, playerId)?.heal) || 0);

  const options = playable.map(cardId => {
    const card = cards.find(entry => String(entry.instanceId ?? entry.id) === String(cardId));
    if (!isAttackCard(cardId)) {
      // эффектная карта играется за свою пользу **сейчас**: карта, у которой ни одно правило не
      // выполняется, сюда не попадает вовсе (вес 0 — вето, как у «шага в никуда»). Незнакомое
      // содержимое (`known: false`) остаётся нейтральным, чтобы новая механика не выпадала из игры.
      const worth = weights.effect
        ? effectWorth(card, state, playerId, { target: reachable, context: economy })
        : null;
      // карта уйдёт в сброс, а рука доберётся до лимита: при тонкой колоде слабая польза не стоит карты
      // (`bot/play/policy.js: keepPrice`, запрос владельца m02166)
      const keep = keepPrice(weights, { fuel: situation.fuel, rivalFuel: situation.rivalFuel });
      // своя цена карты (`effectWorth.cost` — урон своим, сброс своей карты) вычитается из пользы:
      // иначе «Сжечь всех дотла» игралась по одним своим духам, когда врагов в радиусе нет
      const gain = Math.max(
        0,
        (Number(worth?.value) || 0) - (Number(worth?.cost) || 0),
      );
      const harmful = (Number(worth?.cost) || 0) > 0 && gain <= 0;
      const base =
        worth?.known && (worth.fires === 0 || harmful)
          ? 0
          : weights.card + (Number(weights.effect) || 0) * gain;
      // карта с `noReturn` уходит из партии навсегда («Зал суда»): ранняя трата стоит не напечатанной
      // пользы, а всей карты — «Зал суда» бьёт по числу эффектов в сбросе, и в начале партии он пуст
      const permanent =
        (gene('noreturn', Number(weights.noreturn) || 0) > 0 && permanentCard(card) ? 1 : 0) *
        (Number(weights.noreturn) || 0);
      // вето «свойство не сработает» (вес 0) надбавка за метку не снимает: играть карту ради осколка,
      // когда она не делает ничего, — это тот же сброс, только действием
      const weight = Math.max(0, base - keep - permanent);
      return {
        weight: weight > 0 ? weight + shardRushBonus(state, playerId, card, weights) : 0,
        action: { type: 'PICK', kind: 'card', id: cardId },
      };
    }

    const promise = promised
      ? promised(card, state, playerId, { target: reachable, context: economy })
      : null;
    const weight =
      attackWeight(card, weights, {
        weakness,
        average,
        strength: promise?.strength,
        promise: promise?.worth,
        deferred: promise?.deferred ?? 0,
        hp: attackerHp,
        threat: counterThreat,
        fuel: situation.fuel,
        rivalFuel: situation.rivalFuel,
        round: situation.round,
        actionsLeft: situation.actionsLeft,
        inFight: situation.inFight,
        enemyHp: weakness,
        enemyType: reachable?.type ?? null,
        enemyImportant: reachable?.important ?? 0,
        material,
        rivalHand,
        stock: situation.defenseStock,
        rivalCards: rivalHand,
        attackerType,
        attackerImportant,
        cancelRisk,
        healPower: foeHealPower,
      }) + shardRushBonus(state, playerId, card, weights);
    // **Последний щит в атаку.** Гибрид — единственная защита в руке: если у соперника 3+ карт, ответ
    // почти наверняка будет, а оставить героя без ответа ради не-добивающего удара — та самая «тупость».
    // Цена `defensePriceOf` это уже оценивает, но одну карту она не гарантирует: правило перечисления
    // снимает вариант (вес 0), кроме добивания героя и случая, когда других вариантов нет (fallback).
    const lastShieldBlocked =
      Number(gene('lastshield', 1)) > 0 &&
      String(card?.type) === 'hybrid' &&
      Number(economy.defenses) <= 1 &&
      rivalHand >= 3 &&
      !heroKillReachable(
        state,
        playerId,
        card,
        Math.max(Number(card?.value) || 0, Number(promise?.strength) || 0),
      );
    return {
      weight: lastShieldBlocked ? 0 : weight,
      action: { type: 'PICK', kind: 'card', id: cardId },
    };
  });
  if (ui.deck?.clickable) {
    // добор = объявление перемещения; на исходе колоды он приближает истощение, поэтому вес считается
    options.push({
      weight: drawWeight(weights, situation),
      action: { type: 'PICK', kind: 'deck' },
    });
  }
  // Добивание блокера важнее добора: если хоть одна карта в руке бьёт ровно на остаток reachable-цели,
  // добор не предлагаем. Иначе бот «набирал 9 карт» и сбрасывал атаки, стоя перед вороной с 2 hp
  // (замечание владельца, `game_mx0fkuc1_44w11w`). Считается только достижимая цель: на пустом столе
  // добор остаётся добором.
  const killReady =
    weakness > 0 &&
    playable.some(cardId => {
      const card = cards.find(
        entry => String(entry.instanceId ?? entry.id) === String(cardId),
      );
      if (!card || (card.type !== 'attack' && card.type !== 'hybrid')) return false;
      // Печатное число, без `cardPromise`: проверка идёт на каждом узле поиска, а обещание карты
      // считается по правилам и стоит дорого; условные прибавки здесь не нужны — их видит `attackWeight`.
      return Math.max(0, Number(card.value) || 0) >= weakness;
    });
  if (killReady) {
    for (const option of options) {
      if (option.action.type === 'PICK' && option.action.kind === 'deck') option.weight = 0;
    }
  }
  // Последняя карта не уходит на последнее действие, пока в колоде есть доборы: иначе ход кончается
  // пустой рукой, которую видно всем, и любой чужой удар проходит без ответа (правило владельца,
  // m00010 п.7). Добор того же действия даёт карту и объявляет перемещение — бот ничего не теряет,
  // кроме удара этим ходом. Вес 0, а не множитель: веса политики тонут в оценке поиска (§43), а
  // решение здесь должно быть правилом, а не настроением листа.
  if (holdsLastCard(state, playerId, situation, cards)) {
    for (const option of options) {
      if (option.action.type === 'PICK' && option.action.kind === 'card') option.weight = 0;
    }
  }
  if (ui.controls?.ok?.visible && ui.controls.ok.enabled) {
    options.push({ weight: weights.pass, action: { type: 'UI_OK' } });
  }

  return options;
};

/**
 * Последняя карта на последнем действии: рука опустеет, а рука на столе открыта — соперник увидит, что
 * защиты нет. Пока в колоде есть доборы, карту придерживают: добор того же действия возвращает карту в
 * руку и объявляет перемещение (правило владельца, m00010 п.7). Лимит руки учитывается: при полной руке
 * добор всё равно уйдёт в сброс, и держать карту незачем.
 */
const holdsLastCard = (state, playerId, situation, cards) =>
  state.combat == null &&
  String(state.turn?.playerId) === String(playerId) &&
  cards.length === 1 &&
  Number(situation.actionsLeft) <= 1 &&
  Number(situation.fuel) > 0 &&
  Number(situation.hand) < Number(situation.handLimit);

/**
 * Запас пепла: два и больше живых духа в окне умения. Тогда отказ от платы — потерянный темп, а не
 * осторожность: `sacrificeFactor` уже бережёт только последнего духа, но поиск всё равно перебивал
 * предлагателя и оставлял духов на поле (m00010 п.5). Окно узнаётся по кандидатам: все они — свои
 * бойцы группы `ash`, поэтому чужие окна правило не трогает.
 */
const spareSpirit = (state, targeting) => {
  if (targeting?.kind !== 'fighters') return false;
  const candidates = (targeting.candidates ?? []).filter(candidate => candidate.disabled !== true);
  if (candidates.length < 2) return false;
  return candidates.every(candidate => {
    const found = fighterWithOwner(state, candidate.fighterId);
    return found != null && String(found.fighter.group) === 'ash';
  });
};

const playerCards = (state, playerId) =>
  (state.players ?? []).find(player => String(player.id) === String(playerId))?.hand?.cards ?? [];

/** Боец и его владелец по id: по владельцу отличаем свою цель (выбор атакующего) от чужой. */
const fighterWithOwner = (state, fighterId) => {
  for (const player of state.players ?? []) {
    const fighter = (player.fighters ?? []).find(entry => String(entry.id) === String(fighterId));
    if (fighter) return { player, fighter };
  }
  return null;
};

/** Запас колоды игрока: сброс топливом не считается — колода не перетасовывается. */
const deckSize = (state, playerId) => (playerOf(state, playerId)?.deck?.cards ?? []).length;

/**
 * Своё здоровье на поле в той же шкале, что и чужое: герой весит 1, помощник — 0.5. Раньше здесь
 * суммировалось «сырое» здоровье, и материал был несимметричным: три духа по 1 hp считались у себя
 * тремя единицами, а у врага — полутора, из-за чего перевес по здоровью (`wound`, порог `lead`)
 * читался в свою пользу.
 */
const ownHp = (state, playerId) =>
  fightersOf(state, playerId)
    .filter(fighter => fighter.currentPosition != null)
    .reduce(
      (sum, fighter) =>
        sum + (Number(fighter.currentHp) || 0) * (fighter.type === 'hero' ? 1 : 0.5),
      0,
    );

/**
 * «Материал» чужой стороны: здоровье героев плюс половина здоровья помощников (помощник гибнет с
 * одного-двух ударов, поэтому единица его здоровья дешевле). Число открытое — бойцы на столе видны
 * обоим, поэтому метрика остаётся честной.
 */
const rivalHp = (state, playerId) =>
  enemiesOf(state, playerId).reduce(
    (sum, fighter) => sum + (Number(fighter.currentHp) || 0) * (fighter.type === 'hero' ? 1 : 0.5),
    0,
  );

/**
 * Запас колоды соперника (всех чужих игроков): это те же часы партии, что и своя колода, и число
 * открытое — колода лежит на столе. Нужно политике, чтобы решать, тянуть размен или давить.
 */
const rivalDeckSize = (state, playerId) =>
  enemyPlayersOf(state, playerId).reduce(
    (sum, player) => sum + (player.deck?.cards ?? []).length,
    0,
  );

/**
 * Есть ли из чего добирать: **только колода**. Сброс не перетасовывается (`shared/actions/cards.js`),
 * поэтому добор при пустой колоде — это 2 урона истощения главному герою, а не новая карта.
 */
const canDrawCards = (state, playerId) => deckSize(state, playerId) > 0;

/** Карта, которая в сбросе остаётся навсегда (`noReturn`): «Зал суда» Анубиса и подобные. */
const permanentCard = card => card?.noReturn === true || cardById(card?.id)?.noReturn === true;

/**
 * **Последнего духа не жгут** (`.docs/bot-strategies.md`, Ифрит). Окно умения «Пламя преисподней» платит
 * жизнью духа за действие; пока жив **хоть один** дух, «Пепельная стая» бьёт на 4/3 вместо 3/3 — за это
 * последний дух стоит дороже лишнего действия. «Зов пепла» сюда не входит: он стоит 6 именно на пепелище,
 * когда духов не осталось, поэтому карта в руке снимает защиту (см. `feedsOnEmpty`). Множитель к весу
 * клика: 1 — обычный выбор, меньше — жертва последнего. Окно узнаётся по правилу, а не по id умения:
 * `picked` с уроном `$picked`.
 */
const LAST_SPIRIT_KEEP = 0.75;

/**
 * Карта включается на **пустой** группе: её правило проверяет `FIGHTERS { group, min: 0, max: 0 }` — так
 * написан «Зов пепла» (6, когда все духи мертвы). Раньше такой карты не было, и защита последнего духа
 * была безусловной; теперь, если она в руке, дух — топливо, а не охраняемый ресурс.
 */
const feedsOnEmpty = (card, group) =>
  (cardById(card?.id)?.rules ?? []).some(rule =>
    (rule.when ?? []).some(
      fact =>
        String(fact?.fact) === 'FIGHTERS' &&
        String(fact.params?.group ?? '') === String(group) &&
        Number(fact.params?.min) === 0 &&
        Number(fact.params?.max) === 0,
    ),
  );

const sacrificeFactor = (state, playerId, targeting, fighterId, weights) => {
  const power = gene('lastspirit', Number(weights?.lastspirit) || 0);
  if (!(power > 0)) return 1;
  const source = sourceDefinition(state, playerId, targeting?.source);
  const pays = (source?.rules ?? []).some(
    rule =>
      String(rule?.moment) === 'picked' &&
      (rule.then ?? []).some(
        step =>
          step.action === 'SET_HEALTH' &&
          Number(step.delta) < 0 &&
          String(step.fighterIds ?? '') === '$picked',
      ),
  );
  if (!pays) return 1;

  const mine = fightersOf(state, playerId);
  const chosen = mine.find(fighter => String(fighter.id) === String(fighterId));
  if (chosen == null || String(chosen.type) === 'hero') return 1;
  const kind = String(chosen.group ?? chosen.id);
  const same = mine.filter(
    fighter =>
      String(fighter.type) !== 'hero' &&
      (Number(fighter.currentHp) || 0) > 0 &&
      String(fighter.group ?? fighter.id) === kind,
  );
  // на пепелище включается «Зов пепла»: последний дух оплачивает и действие, и карту — не бережём
  if (same.length <= 1 && playerCards(state, playerId).some(card => feedsOnEmpty(card, kind))) return 1;

  return same.length <= 1 ? Math.max(0.1, 1 - LAST_SPIRIT_KEEP * Math.min(1, power)) : 1;
};
