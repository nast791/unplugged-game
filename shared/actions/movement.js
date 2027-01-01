import { SET_CARDS } from '#shared/actions/cards.js';
import { SET_FIGHTER_CELL } from '#shared/actions/fighter.js';
import { SET_HEALTH } from '#shared/actions/health.js';
import { SET_STATUS } from '#shared/actions/status.js';
import { openMovementChoice, finishMovementChoice } from '#shared/actions/combat.js';
import { addTemporaryTerrain } from '#shared/actions/terrain.js';
import { STATUS_UNTIL_DEFAULT, statusOf } from '#shared/constants/statuses.js';
import { pathInRadius } from '#shared/helpers/board.js';
import { findCardInHand, findFighter, findPlayer, isEnemyPlayer } from '#shared/helpers/base.js';
import { stepsBetween } from '#shared/helpers/mapGenerator.js';
import { cellTerrains } from '#shared/helpers/placement.js';
import { addStat, noteVisitedTerrains } from '#shared/helpers/stats.js';
import {
  blockedCellsForStep,
  bonusCardIds,
  draftFighter,
  movementBudget,
  movementDestinations,
  movementFighterRejection,
  movementOnOccupiedCell,
  occupiedCellIds,
} from '#shared/helpers/turn.js';

const playerIdOf = (partyState, action) => action.playerId ?? partyState.turn?.playerId;

/** Бойцы, стоящие на клетке: урон на проходе бьёт по тем, кто оказался на клетках маршрута. */
const fightersOnCell = (partyState, cellId) => {
  const out = [];
  for (const player of partyState.players ?? []) {
    for (const fighter of player.fighters ?? []) {
      if (fighter.currentPosition == null) continue;
      if (String(fighter.currentPosition) !== String(cellId)) continue;
      out.push({ player, fighter });
    }
  }
  return out;
};

/**
 * Маршрут шага: клетки, которые боец проходит внутри своего радиуса. Шаг — «откуда → куда», поэтому
 * маршрут достраивается кратчайшим путём по тем же клеткам, что и подсветка (`blockedCellsForStep`).
 */
const stepRoute = (partyState, movement, playerId, fighter, cellId) => {
  if (!findPlayer(partyState, playerId)) return null;

  return pathInRadius(
    partyState.map?.nodes ?? [],
    fighter.currentPosition,
    cellId,
    movement.origins?.[String(fighter.id)] ?? fighter.currentPosition,
    movementBudget(fighter, movement),
    blockedCellsForStep(partyState, fighter.id, movement),
  );
};

/**
 * Урон на проходе (`damageOnPass`): бойцы противника, стоящие на клетках, в которые боец **вошёл**
 * этим шагом. Свои не страдают. Каждый проход считается отдельно: пройти сквозь того же бойца дважды —
 * два урона. Урон идёт обычным `SET_HEALTH`: герой теряет здоровье, помощник гибнет на нуле
 * (с моментом `lost` его владельца).
 *
 * `healOnPass` («крадёт здоровье») — идущий получает столько же за каждый проход: лечение идёт
 * тем же `SET_HEALTH`, поэтому выше начального здоровья боец не поднимается.
 */
const damagePassedFighters = (
  partyState,
  movement,
  playerId,
  route,
  damage,
  { heal = 0, moverId } = {},
) => {
  const hurt = [];

  for (const cellId of route) {
    for (const { player, fighter } of fightersOnCell(partyState, cellId)) {
      const fighterId = String(fighter.id);
      if (!isEnemyPlayer(partyState, playerId, player)) continue;
      hurt.push(fighterId);
    }
  }

  if (hurt.length === 0) return partyState;

  let state = partyState;

  // статус на проходе («наложите Ослепление на всех, через кого прошла»): ставится до урона, чтобы
  // боец, погибший от него, не сделал шаг ошибкой «боец не найден»
  const passStatus = movement.statusOnPass ?? null;
  if (passStatus != null) {
    state = SET_STATUS(state, {
      playerId,
      fighterIds: hurt,
      status: passStatus.status,
      until: passStatus.until,
      value: true,
      source: movement.source ?? null,
    });
  }

  // смертельный урон объявляет источник: правило `lost` карты, открывшей перемещение, тоже срабатывает
  if (damage > 0) {
    state = SET_HEALTH(state, {
      fighterIds: hurt,
      delta: -damage,
      source: movement.source ?? null,
      playedCard: movement.playedCard ?? null,
      playerId,
      sourceFighterId: moverId ?? null,
    });
  }

  if (heal > 0 && moverId != null) {
    SET_HEALTH(state, {
      fighterIds: [String(moverId)],
      delta: heal * hurt.length,
      playerId,
    });
  }

  return state;
};

/** Список бойцов из правила (объекты FIGHTERS, id или строка привязки) → список id. */
const fighterIdList = fighters => {
  if (fighters == null) return null;

  const list = Array.isArray(fighters) ? fighters : [fighters];
  return list
    .map(entry => {
      if (entry == null) return null;
      if (typeof entry === 'object') {
        const id = entry.fighterId ?? entry.id;
        return id == null ? null : String(id);
      }
      return String(entry);
    })
    .filter(Boolean);
};

/**
 * Есть ли куда шагнуть: у каждого возможного бойца проверяются его доступные клетки. Черновик
 * собирается здесь же — проверка идёт по тому состоянию, которое черновик задаёт (бюджет, список
 * бойцов, проход сквозь врагов), а не по владельцу.
 */
export const movementHasDestination = (partyState, draft, playerId) => {
  const movable =
    draft.fighters == null
      ? (findPlayer(partyState, playerId)?.fighters ?? [])
          .filter(
            fighter => movementFighterRejection(partyState, draft, playerId, fighter.id) == null,
          )
          .map(fighter => String(fighter.id))
      : draft.fighters.map(String);

  if (movable.length === 0) return false;
  // проверяем на месте: `movementDestinations` читает черновик из состояния
  const previous = partyState.movement;
  partyState.movement = draft;
  try {
    return movable.some(
      fighterId => movementDestinations(partyState, playerId, fighterId).length > 0,
    );
  } finally {
    partyState.movement = previous;
  }
};

/** Есть ли чем усилить перемещение: карта с бонусом в руке добавляет радиус, то есть и клетки. */
const canExtendMovement = (partyState, playerId) => bonusCardIds(partyState, playerId).length > 0;

/**
 * Открыть черновик перемещения.
 * Обычное перемещение (клик по колоде) — бюджет у каждого бойца свой (`fighter.move`).
 * Перемещение от эффекта карты задаёт правило: `budget` (сколько клеток каждому бойцу),
 * `fighters` (кого вообще можно двигать), `optional` (можно не двигать никого),
 * `throughEnemies` (разрешить проход сквозь врагов — «Возрождение стаи»), `damageOnPass`
 * (урон бойцам противника на клетках маршрута — «Метель из осколков») и `healOnPass`
 * (идущий забирает столько же здоровья себе — «Пепельный ветер» Ифрита: «крадёт здоровье»),
 * `terrainOnStep` (клетка, на которую шагнули, получает временную землю — «Три обещания» Ифрита).
 * Внутри боя такое перемещение ещё и ставит бой на паузу — эффект ждёт, пока игрок подвигал.
 *
 * **Пустое перемещение не открывается** (решение владельца): если ни один боец не может шагнуть ни на
 * одну клетку, окно не появляется вовсе — свойство карты просто не срабатывает, и шаг эффекта помечается
 * «не сработало» (`shared/cards/run.js: stepStatus`: состояние не изменилось). Это защита от тупика:
 * в обязательном окне без клеток не было ни одного легального действия, и партия вставала намертво
 * (`ifrit` против `snow-queen`, сид 33). Исключение —
 * обычное перемещение с картой усиления в руке: она расширяет радиус, значит выбор всё-таки есть.
 * params: { op: 'open', playerId?, budget?, fighters?, optional?, throughEnemies?, damageOnPass?,
 *           healOnPass?, statusOnPass?, terrainOnStep?, source?, playedCard? }
 * `damageOnPass` / `healOnPass` считают каждый проход: вернуться и пройти сквозь того же бойца ещё раз —
 * ещё урон и ещё лечение.
 * `statusOnPass` — статус всем бойцам противника, чьи клетки боец прошёл за это перемещение:
 * `{ status: 'blinded', until: 'sourceTurnEnd' }` (статус висит до конца следующего хода того, кто его
 * наложил). Телепорт — не шаг, статусов не ставит; каждый проход через бойца накладывает статус заново
 * (тот же статус не усиливается).
 */
const openMovement = (partyState, action) => {
  if (partyState.movement) {
    throw new Error('SET_MOVEMENT: перемещение уже открыто');
  }

  const playerId = playerIdOf(partyState, action);
  if (playerId == null) throw new Error('SET_MOVEMENT: нужен playerId');
  if (!findPlayer(partyState, playerId)) {
    throw new Error(`SET_MOVEMENT: игрок ${playerId} не найден`);
  }

  const fighters = fighterIdList(action.fighters);
  const budget = action.budget == null ? null : Math.max(0, Number(action.budget) || 0);
  // ноль и мусор в damageOnPass — это «урона нет»: без него поведение перемещения прежнее
  const passDamage = Number(action.damageOnPass);
  const damageOnPass = Number.isFinite(passDamage) && passDamage > 0 ? passDamage : null;
  // «крадёт здоровье»: за каждого пройденного бойца противника идущий получает столько же себе
  const passHeal = Number(action.healOnPass);
  const healOnPass = Number.isFinite(passHeal) && passHeal > 0 ? passHeal : null;
  // временная земля под шагнувшим: пустая строка — «земли нет». Какие земли существуют, движок
  // не знает — это контент; неизвестная земля на доске рисуется дефолтным цветом и подписью
  // «Неизвестная земля» (`useTerrains`)
  const stepTerrain =
    action.terrainOnStep == null || action.terrainOnStep === ''
      ? null
      : String(action.terrainOnStep);

  // статус на проходе: неизвестный статус — ошибка контента, а не тихий пропуск
  let statusOnPass = null;
  if (action.statusOnPass != null && typeof action.statusOnPass === 'object') {
    const statusId = String(action.statusOnPass.status ?? '');
    if (statusOf(statusId) == null) {
      throw new Error(`SET_MOVEMENT: неизвестный статус "${statusId}"`);
    }
    statusOnPass = {
      status: statusId,
      until: String(action.statusOnPass.until ?? STATUS_UNTIL_DEFAULT),
    };
  }

  const draft = {
    playerId: String(playerId),
    origins: {},
    bonus: 0,
    bonusUsed: false,
    budget,
    fighters,
    optional: action.optional === true,
    // постановка без шага (`teleport`: «Зал суда», «Немой приговор») и окно на один перенос:
    // обычный черновик этих полей не несёт, чтобы форма окна оставалась прежней
    ...(action.teleport === true ? { teleport: true } : {}),
    ...(action.once === true ? { once: true } : {}),
    // одно перемещение на выбор из списка: шаг другого бойца возвращает первого на исходную клетку
    ...(action.oneOf === true ? { oneOf: true } : {}),
    // проход сквозь врагов — пошаговое наступление: соседняя клетка за клик, клетка врага тоже шаг
    throughEnemies: action.throughEnemies === true,
    // пошаговое наступление: карты с проходом сквозь врагов двигают бойца по **одной клетке** за клик,
    // подсветка — соседние клетки и пересчитывается после каждого шага (`shared/helpers/turn.js`)
    ...(action.throughEnemies === true ? { stepwise: true } : {}),
    damageOnPass,
    healOnPass,
    // статус на проходе: то же поле черновика, что урон, — маршрут считается и для него
    ...(statusOnPass != null ? { statusOnPass } : {}),
    terrainOnStep: stepTerrain,
    moves: [],
    source: action.source == null ? null : String(action.source),
    playedCard: action.playedCard ?? null,
  };

  // некуда идти — окно не открываем: у эффекта карта просто не срабатывает, у обычного действия
  // остаётся только карта усиления (она и добавляет радиус)
  if (!movementHasDestination(partyState, draft, playerId)) {
    if (draft.source != null || !canExtendMovement(partyState, playerId)) return partyState;
  }

  partyState.movement = draft;

  // пауза боя нужна только внутри боя: эффектная карта ведёт свою очередь шагов
  if (action.source != null && partyState.combat) {
    openMovementChoice(partyState, {
      playerId,
      source: action.source,
      optional: action.optional === true,
      budget,
      fighters,
    });
  }

  return partyState;
};

/**
 * Один из двух: шаг другого бойца возвращает предыдущего на его исходную клетку. Выбор держится
 * до подтверждения окна, поэтому «поводил Анубиса, поводил Амат» не оставляет на поле обоих.
 */
const rollbackOtherFighter = (partyState, movement, fighterId) => {
  const activeId = movement.activeFighterId;
  if (activeId == null || String(activeId) === String(fighterId)) return;

  const moves = (movement.moves ?? []).filter(move => String(move.fighterId) === String(activeId));
  if (moves.length === 0) return;

  const home = movement.origins?.[String(activeId)] ?? moves[0].from;
  SET_FIGHTER_CELL(partyState, {
    fighterId: activeId,
    cellId: home,
    teleport: true,
    skipTeleportStat: true,
  });
  movement.moves = (movement.moves ?? []).filter(
    move => String(move.fighterId) !== String(activeId),
  );
};

/** Шаг бойца: origin запоминается при первом шаге, радиус считается от него. */
const stepMovement = (partyState, action) => {
  const movement = partyState.movement;
  if (!movement) throw new Error('SET_MOVEMENT: перемещение не открыто');

  const playerId = playerIdOf(partyState, action);
  if (String(movement.playerId) !== String(playerId)) {
    throw new Error('SET_MOVEMENT: это чужое перемещение');
  }

  // список из правила важнее владельца: принудительное перемещение двигает чужих бойцов
  const reason = movementFighterRejection(partyState, movement, playerId, action.fighterId);
  if (reason) throw new Error(`SET_MOVEMENT: ${reason}`);

  const fighter = draftFighter(partyState, movement, playerId, action.fighterId);
  if (fighter.currentPosition == null) {
    throw new Error('SET_MOVEMENT: боец не расставлен');
  }
  const { player: owner } = findFighter(partyState, action.fighterId);

  if (movement.oneOf === true) {
    rollbackOtherFighter(partyState, movement, action.fighterId);
    movement.activeFighterId = String(action.fighterId);
    // возвращённый боец мог занять ту клетку, куда шагает выбранный: проверяем по новому полю
    if (occupiedCellIds(partyState, action.fighterId).has(String(action.cellId))) {
      throw new Error(`SET_MOVEMENT: клетка ${action.cellId} занята`);
    }
  }

  const fighterId = String(action.fighterId);
  if (movement.origins[fighterId] == null) {
    movement.origins[fighterId] = fighter.currentPosition;
  }

  const from = fighter.currentPosition;

  // урон на проходе: маршрут нужен только тому перемещению, которое его наносит (или крадёт здоровье)
  const damage = Number(movement.damageOnPass) || 0;
  const heal = Number(movement.healOnPass) || 0;
  const placesTerrain = movement.terrainOnStep != null && movement.teleport !== true;
  // статус на проходе: маршрут нужен и ему, телепорт — не шаг
  const passesStatus = movement.statusOnPass != null;

  // пошаговое наступление (проход сквозь врагов): шаг ровно на соседнюю клетку, боец остаётся на ней.
  // Клетка врага — тоже шаг: урон и лечение на проходе считаются по ней, а уйти с неё обязывает подсветка
  // (остановиться на чужой клетке движок не даст — `movementOnOccupiedCell`)
  if (movement.stepwise === true) {
    const route = [String(from), String(action.cellId)];
    let state = SET_FIGHTER_CELL(partyState, {
      fighterId: action.fighterId,
      cellId: action.cellId,
    });
    // маршрут пишем только там, где он что-то значит: урон, лечение, статус или временная земля
    movement.moves.push({
      fighterId,
      from,
      to: action.cellId,
      ...(damage > 0 || heal > 0 || placesTerrain || passesStatus ? { route } : {}),
    });
    if (placesTerrain) {
      state = addTemporaryTerrain(state, action.cellId, movement.terrainOnStep, playerId);
    }
    noteVisitedTerrains(
      owner,
      route.flatMap(cellId => cellTerrains(state, cellId)),
    );

    // шаги кончились и подсвеченных клеток больше нет — эффект закрывается сам (см. ниже).
    // Проход считается по клетке, в которую вошли: старт-клетка шага уже была пройдена раньше
    return closeExhaustedMovement(
      damagePassedFighters(state, movement, playerId, [String(action.cellId)], damage, {
        heal,
        moverId: fighterId,
      }),
      movement,
      playerId,
      fighterId,
    );
  }

  const route =
    movement.teleport === true
      ? null
      : stepRoute(partyState, movement, playerId, fighter, action.cellId);

  // постановка без прохода — не шаг: флаг «двигался в этом ходу» не ставится (телепорт)
  let state = SET_FIGHTER_CELL(partyState, {
    fighterId: action.fighterId,
    cellId: action.cellId,
    ...(movement.teleport === true ? { teleport: true, playerId } : {}),
  });

  // временная земля ложится на весь пройденный путь, а не только на клетку прихода: телепорт — не шаг
  if (placesTerrain) {
    for (const cellId of route?.length ? route : [action.cellId]) {
      state = addTemporaryTerrain(state, cellId, movement.terrainOnStep, playerId);
    }
  }
  if (route?.length) {
    noteVisitedTerrains(
      owner,
      route.flatMap(cellId => cellTerrains(state, cellId)),
    );
  }

  const move = { fighterId, from, to: action.cellId };
  // запись маршрута — только там, где он что-то значит: шаг с уроном на проходе
  if (route && (damage > 0 || heal > 0 || placesTerrain || passesStatus)) move.route = route;
  movement.moves.push(move);

  if (!route?.length) return closeExhaustedMovement(state, movement, playerId, fighterId);

  return closeExhaustedMovement(
    damagePassedFighters(state, movement, playerId, route, damage, {
      heal,
      moverId: fighterId,
    }),
    movement,
    playerId,
    fighterId,
  );
};

/**
 * Эффект «веди бойца, пока есть куда» (Ева, «Тыгыдык в три ночи»): когда шаги кончились и подсвеченных
 * клеток не осталось, действие закрывается само — иначе игрок видит пустое поле и должен ещё раз
 * нажать «Закончить эффект» (просьба владельца). Обычное перемещение хода так не закрывается: там
 * игрок заканчивает действие сам. С занятой клетки уйти обязаны, поэтому такой случай не закрываем.
 */
const closeExhaustedMovement = (partyState, movement, playerId, fighterId) => {
  if (movement?.source == null) return partyState;
  if (movementOnOccupiedCell(partyState, playerId)) return partyState;

  const movers = (movement.fighters?.length ? movement.fighters : [fighterId]).map(String);
  const canMove = movers.some(id => movementDestinations(partyState, playerId, id).length > 0);
  if (canMove) return partyState;

  return closeMovement(partyState, { op: 'close', playerId });
};

/** Усиление перемещения: карта из руки в сброс, её bonus — всему действию, один раз. */
const applyMovementBonus = (partyState, action) => {
  const movement = partyState.movement;
  if (!movement) throw new Error('SET_MOVEMENT: перемещение не открыто');

  const playerId = playerIdOf(partyState, action);
  if (String(movement.playerId) !== String(playerId)) {
    throw new Error('SET_MOVEMENT: это чужое перемещение');
  }
  if (movement.bonusUsed) {
    throw new Error('SET_MOVEMENT: усиление уже использовано');
  }
  if (action.cardId == null) throw new Error('SET_MOVEMENT: нужен cardId');

  const card = findCardInHand(findPlayer(partyState, playerId), action.cardId);
  if (!card) {
    throw new Error(`SET_MOVEMENT: карты "${action.cardId}" нет в руке`);
  }

  const amount = Number(card.bonus) || 0;
  if (amount <= 0) {
    throw new Error(`SET_MOVEMENT: у карты "${action.cardId}" нет усиления`);
  }

  SET_CARDS(partyState, {
    playerId,
    op: 'discard',
    cardIds: [action.cardId],
  });
  movement.bonus = (Number(movement.bonus) || 0) + amount;
  movement.bonusUsed = true;
  /**
   * Карта усиления остаётся в черновике перемещения: она уже в сбросе, но игроки видят её **открытой**
   * (своя рука и чужая не видны), пока действие не закрыто — так понятно, какой бонус применяется.
   * В сбросе карта лежит целиком, поэтому наружу уходит копия: черновик не даёт править зону.
   */
  movement.card = { ...card };
  if (action.reveal === true) {
    partyState.discardReveal = {
      seq: (Number(partyState.discardReveal?.seq) || 0) + 1,
      playerId: String(playerId),
      card: { ...card },
      bonus: amount,
      awaiting: true,
    };
    movement.bonusAwaiting = true;
  }
  return partyState;
};

const closeMovement = (partyState, action) => {
  const movement = partyState.movement;
  const playerId = playerIdOf(partyState, action);
  if (movement && playerId != null && String(movement.playerId) !== String(playerId)) {
    throw new Error('SET_MOVEMENT: это чужое перемещение');
  }

  // на клетке врага не останавливаются: проход сквозь — это шаг, а не место (пошаговое наступление)
  if (movement && playerId != null && movementOnOccupiedCell(partyState, playerId)) {
    throw new Error('SET_MOVEMENT: нельзя закончить перемещение на клетке, занятой другим бойцом');
  }

  /** Перемещение от эффекта карты: ходы забирает пауза боя, её и закрывает фаза. */
  if (movement?.source != null) {
    finishMovementChoice(partyState, movement.moves ?? []);
  }

  if (movement && movement.teleport !== true) {
    for (const move of movement.moves ?? []) {
      const distance = stepsBetween(partyState.map?.nodes, move.from, move.to);
      if (!distance || distance <= 0) continue;
      const owner = findFighter(partyState, move.fighterId).player;
      addStat(owner, 'cellsMoved', distance);
    }
  }

  partyState.movement = null;
  return partyState;
};

/**
 * SET_MOVEMENT — черновик перемещения: открыть, шагнуть бойцом, усилить, закрыть.
 * params: { op: 'open' | 'step' | 'bonus' | 'close', playerId?, fighterId?, cellId?, cardId?,
 *           reveal?, budget?, fighters?, optional?, throughEnemies?, damageOnPass? }
 */
export const SET_MOVEMENT = (partyState, action = {}) => {
  const op = action.op ?? 'open';
  if (op === 'open') return openMovement(partyState, action);
  if (op === 'step') return stepMovement(partyState, action);
  if (op === 'bonus') return applyMovementBonus(partyState, action);
  if (op === 'close') return closeMovement(partyState, action);
  throw new Error(`SET_MOVEMENT: op "${op}" (нужны open | step | bonus | close)`);
};

export default SET_MOVEMENT;
