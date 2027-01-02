import { SET_CARDS } from '#shared/actions/cards.js';
import { SET_HEALTH } from '#shared/actions/health.js';
import { effectiveAttackRange, statusCardValueDelta } from '#shared/constants/statuses.js';
import {
  findCardInZone,
  findFighter,
  findPlayer,
  setZoneCards,
  takeCardFromZone,
  zoneCards,
} from '#shared/helpers/base.js';
import { bfsDistance } from '#shared/helpers/board.js';
import {
  cardBonus,
  cardKey,
  cardValue,
  fighterMatchesCard,
  hasFighterForCard,
  isAttackCard,
  isDefenseCard,
} from '#shared/helpers/cards.js';
import { healthStats } from '#shared/helpers/damage.js';
import {
  attackCandidates,
  attackTargets,
  buildCombatEffects,
  combatOutcome,
  consumedEffectKeys,
  defenseCardIds,
  isCombatParticipant,
  restoreConsumedEffects,
} from '#shared/helpers/combat.js';
import { addStat, maxStat, noteCardDamage, noteCardPlayed, noteCardSave } from '#shared/helpers/stats.js';

const playerIdOf = (partyState, action) => action.playerId ?? partyState.turn?.playerId;

/**
 * Значение выложенной карты с поправкой на статусы бойца: «Ослепление» отнимает 1, ниже 0 не опускаем.
 * Поправка входит в число карты один раз, до эффектов боя, — свойства вида «атака этой карты равна 6»
 * ставят число целиком и её не получают.
 */
const fighterCardValue = (partyState, fighterId, card) => {
  const fighter = fighterId == null ? null : findFighter(partyState, fighterId)?.fighter;
  const delta = fighter == null ? 0 : statusCardValueDelta(fighter);
  return Math.max(0, cardValue(card) + delta);
};

/**
 * Объявление атаки: карта остаётся в руке, пока выбирают атакующего/цель, и уходит в закрытую
 * только на защите (в сброс попадёт при закрытии боя).
 */
const openCombat = (partyState, action) => {
  if (partyState.combat) throw new Error('SET_COMBAT: бой уже идёт');

  const playerId = playerIdOf(partyState, action);
  if (playerId == null) throw new Error('SET_COMBAT: нужен playerId');

  const player = findPlayer(partyState, playerId);
  if (!player) throw new Error(`SET_COMBAT: игрок ${playerId} не найден`);
  if (action.cardId == null) throw new Error('SET_COMBAT: нужен cardId');

  const card = findCardInZone(player.hand, action.cardId);
  if (!card) throw new Error(`SET_COMBAT: карты "${action.cardId}" нет в руке`);
  if (!isAttackCard(card)) {
    throw new Error(`SET_COMBAT: карта "${action.cardId}" не атакует`);
  }
  if (!hasFighterForCard(partyState, playerId, card)) {
    throw new Error(`SET_COMBAT: карта "${action.cardId}" привязана к бойцу, которого нет на поле`);
  }

  const candidates = attackCandidates(partyState, playerId, card);
  if (candidates.length === 0) {
    throw new Error('SET_COMBAT: никто из бойцов не достаёт врага этой картой');
  }

  // привязка карты может быть и id героя, и группой помощников (harpies): кандидаты уже отфильтрованы
  // по ней, поэтому атакующего берём сами только когда он один, иначе его выбирает игрок
  const attackerFighterId = candidates.length === 1 ? candidates[0].fighterId : null;

  // Пока игрок выбирает атакующего/цель, карта остаётся в руке: в центр она летит только после
  // выбора, иначе закрывает поле. В сброс/закрытие уйдёт при переходе к защите и в discardCombatCards.
  partyState.combat = {
    stage: 'attacker',
    attackerPlayerId: String(playerId),
    defenderPlayerId: null,
    attackerFighterId,
    targetFighterId: null,
    attackCard: card,
    defenseCard: null,
    attackValue: fighterCardValue(partyState, attackerFighterId, card),
    // «замена защиты»: защитник обязан выложить другую карту (ставит op replaceDefense)
    defenseRequired: false,
    defenseReplaced: false,
  };

  return attackerFighterId ? chooseTargetOrDefense(partyState, partyState.combat) : partyState;
};

/**
 * Дальше либо выбор цели, либо сразу защита: цель выбирают кликом только когда их несколько,
 * единственную берём сами (иначе игрок упирается в «выберите цель», где выбора нет).
 */
const takeAttackCardFromHand = (partyState, combat) => {
  const owner = findPlayer(partyState, combat?.attackerPlayerId);
  if (!owner || !combat?.attackCard) return;
  takeCardFromZone(owner.hand, cardKey(combat.attackCard));
};

const chooseTargetOrDefense = (partyState, combat) => {
  const targets = attackTargets(partyState, combat.attackerPlayerId, combat.attackerFighterId);

  if (targets.length === 1) {
    combat.targetFighterId = targets[0].fighterId;
    combat.defenderPlayerId = targets[0].playerId;
    combat.stage = 'defense';
    takeAttackCardFromHand(partyState, combat);
    return partyState;
  }

  combat.stage = 'target';
  return partyState;
};

/** Выбор атакующего, когда карту могут применить несколько своих бойцов. */
const pickCombatAttacker = (partyState, action) => {
  const combat = partyState.combat;
  if (!combat) throw new Error('SET_COMBAT: бой не идёт');
  if (combat.stage !== 'attacker') {
    throw new Error(`SET_COMBAT: атакующий уже определён (stage "${combat.stage}")`);
  }

  const candidates = attackCandidates(partyState, combat.attackerPlayerId, combat.attackCard);
  const chosen = candidates.find(entry => String(entry.fighterId) === String(action.fighterId));
  if (!chosen) {
    throw new Error(`SET_COMBAT: боец "${action.fighterId}" не может атаковать этой картой`);
  }

  combat.attackerFighterId = chosen.fighterId;
  // карту могли объявить до выбора атакующего (их было несколько): число пересобираем под него
  combat.attackValue = fighterCardValue(partyState, combat.attackerFighterId, combat.attackCard);
  return chooseTargetOrDefense(partyState, combat);
};

/** Выбор цели: дальше бой ждёт защиту. */
const pickCombatTarget = (partyState, action) => {
  const combat = partyState.combat;
  if (!combat) throw new Error('SET_COMBAT: бой не идёт');
  if (combat.stage !== 'target') {
    throw new Error(`SET_COMBAT: цель выбирается на stage "target" (сейчас "${combat.stage}")`);
  }

  const targets = attackTargets(partyState, combat.attackerPlayerId, combat.attackerFighterId);
  const chosen = targets.find(entry => String(entry.fighterId) === String(action.fighterId));
  if (!chosen) {
    throw new Error(`SET_COMBAT: цель "${action.fighterId}" недоступна`);
  }

  combat.targetFighterId = chosen.fighterId;
  combat.defenderPlayerId = chosen.playerId;
  combat.stage = 'defense';
  takeAttackCardFromHand(partyState, combat);
  return partyState;
};

const combatAt = (partyState, stage) => {
  const combat = partyState.combat;
  if (!combat) throw new Error('SET_COMBAT: бой не идёт');
  if (combat.stage !== stage) {
    throw new Error(`SET_COMBAT: шаг "${stage}" недоступен на stage "${combat.stage}"`);
  }
  return combat;
};

/** Ответ защитника: карта defense|hybrid либо пас (защита 0). Действий не тратит. */
const setDefense = (partyState, action) => {
  const combat = combatAt(partyState, 'defense');

  const defenderId = combat.defenderPlayerId;
  const playerId = playerIdOf(partyState, action);
  if (playerId == null || String(playerId) !== String(defenderId)) {
    throw new Error(`SET_COMBAT: защищается игрок ${defenderId}`);
  }

  const defender = findPlayer(partyState, defenderId);
  if (!defender) throw new Error(`SET_COMBAT: игрок ${defenderId} не найден`);

  // очередь могли пересобрать при замене защиты: уже отработавшие шаги повторять нельзя
  const previousEffects = combat.effects ?? [];

  combat.defendedWithCard = false;
  combat.defenseCard = null;
  combat.defenseValue = 0;
  combat.defenseRequired = false;

  if (action.cardId != null) {
    const card = findCardInZone(defender.hand, action.cardId);
    if (!card) {
      throw new Error(`SET_COMBAT: карты "${action.cardId}" нет в руке защитника`);
    }
    if (!isDefenseCard(card)) {
      throw new Error(`SET_COMBAT: карта "${action.cardId}" не защищает`);
    }
    // карта бойца играется только за этого бойца: атакуют героя — карта помощника не подходит
    const target = findFighter(partyState, combat.targetFighterId).fighter;
    if (!fighterMatchesCard(target, card)) {
      throw new Error(`SET_COMBAT: карта "${action.cardId}" не для бойца, которого атакуют`);
    }
    if (!hasFighterForCard(partyState, defenderId, card)) {
      throw new Error(
        `SET_COMBAT: карта "${action.cardId}" привязана к бойцу, которого нет на поле`,
      );
    }

    takeCardFromZone(defender.hand, action.cardId);
    combat.defenseCard = card;
    combat.defenseValue = fighterCardValue(partyState, combat.targetFighterId, card);
    combat.defendedWithCard = true;
    combat.defendedWithCard = true;
  }

  combat.stage = 'reveal';
  // обе карты известны: строим очередь эффектов, которую дальше разыгрывает cards/run.js.
  // После замены защиты очередь собирается заново — под новую карту: то, что уже отработало, помечаем.
  combat.effects = restoreConsumedEffects(
    buildCombatEffects(combat),
    consumedEffectKeys(previousEffects),
  );
  return partyState;
};

/**
 * Ключ шага, который выполняется **сейчас**: первый ожидающий шаг карты атакующего. Замена защиты
 * пересобирает очередь под новую карту, и без этой отметки тот же шаг «Амат разрывает» остался бы
 * `pending` — `advanceCombat` разыграл бы его второй раз, получил «уже заменено» и записал свойство
 * в «не сработало», хотя защита уже сброшена (замечание владельца, партия `game_mx0fkuc1_44w11w`).
 */
const runningEffectKey = (effects, cardId) => {
  const pending = (effects ?? []).find(
    entry => entry.status === 'pending' && String(entry.cardId) === String(cardId),
  );
  if (!pending) return null;

  const same = (effects ?? []).filter(
    entry =>
      entry.side === pending.side &&
      entry.moment === pending.moment &&
      String(entry.cardId) === String(pending.cardId),
  );

  return `${pending.side}|${pending.moment}|${pending.cardId}|${same.indexOf(pending)}`;
};

/**
 * Замена защиты («Амат разрывает»): защитник сбрасывает выложенную карту и защищается другой.
 * Экшен делает всё сам, чтобы правило карты осталось одной строкой: старую защиту — в сброс,
 * число обнулить, посмотреть, есть ли у защитника чем меняться.
 * Есть — бой возвращается на шаг защиты (`stage: 'defense'`), и фаза `defense` ждёт клика защитника
 * (окно обязательное: пасовать нельзя, пока есть карта). Нет — защиты нет, бой идёт дальше с нулём.
 * Очередь эффектов пересобирается с сохранением отработавших шагов.
 */
const replaceDefense = (partyState, action) => {
  const combat = combatAt(partyState, 'reveal');

  // замена в бою одна: очередь пересобирается, и то же правило попадёт в неё снова — второй раз молчим
  if (combat.defenseReplaced === true) return partyState;

  const playerId = playerIdOf(partyState, action);
  if (playerId == null || String(playerId) !== String(combat.attackerPlayerId)) {
    throw new Error('SET_COMBAT: замену защиты объявляет атакующий');
  }

  const previousEffects = combat.effects ?? [];
  const replacedCard = combat.defenseCard;
  // шаг «во время битвы», который и вызвал замену, уже выполняется: в пересобранной очереди он
  // отработавший, иначе `advanceCombat` разыграет его второй раз и запишет в «не сработало»
  const consumed = consumedEffectKeys(previousEffects);
  const running = runningEffectKey(previousEffects, cardKey(combat.attackCard));
  if (running) consumed.add(running);

  // выложенная карта уходит в сброс владельца (не в руку): её уже видели, второй раз она не сыграет
  if (replacedCard) {
    const discard = zoneCards(findPlayer(partyState, combat.defenderPlayerId).discard);
    discard.push(replacedCard);
    setZoneCards(findPlayer(partyState, combat.defenderPlayerId), 'discard', discard);
  }

  // снимок вскрытия, открытый заменённой картой, снимается вместе с ней: иначе карта с тем же
  // свойством («Раскройте верхнюю карту колоды противника») упрётся в «колода уже раскрыта»
  if (replacedCard && partyState.reveal != null) {
    const replacedKey = String(cardKey(replacedCard));
    const rest = (partyState.reveal ?? []).filter(
      entry => String(entry?.source ?? '') !== replacedKey,
    );
    partyState.reveal = rest.length > 0 ? rest : null;
  }

  combat.defenseCard = null;
  combat.defenseValue = 0;
  combat.defendedWithCard = false;
  combat.defenseReplaced = true;

  const canReplace = defenseCardIds(partyState, combat.defenderPlayerId).length > 0;
  combat.defenseRequired = canReplace;
  combat.stage = canReplace ? 'defense' : 'reveal';
  combat.effects = restoreConsumedEffects(buildCombatEffects(combat), consumed);

  return partyState;
};

/** Вскрытие карт. Точка врезки эффектов «мгновенно» / «во время битвы» и усиления атаки. */
const revealCombat = partyState => {
  const combat = combatAt(partyState, 'reveal');
  combat.stage = 'resolve';
  return partyState;
};

/**
 * Правка числа боя эффектом «во время боя»: бой уже вскрыт, но ещё не посчитан (stage = reveal).
 * Так усиление атаки и ослабление защиты попадают в формулу, а не после неё.
 * `delta` прибавляется к числу, `to` задаёт число целиком (свойство вида «атака этой карты равна 5»).
 * Сторона — числом (`attack` | `defense`) или картой боя (`self` | `opponent` | `attacker` | `defender`):
 * «карта оппонента» — это защита, если я атакую, и атака, если атакуют меня.
 * Уже добавленные к числу бонусы при этом сохраняются — правило меняет только само число карты.
 * `floor` — необязательная нижняя граница для `delta`: без неё уход ниже нуля остаётся ошибкой.
 * params: { op: 'value', side, delta?, to?, floor? }
 */
const setCombatValue = (partyState, action) => {
  const combat = combatAt(partyState, 'reveal');

  const playerId = playerIdOf(partyState, action);
  if (playerId == null || !isCombatParticipant(partyState, playerId)) {
    throw new Error('SET_COMBAT: менять числа боя может только его участник');
  }

  const side = valueSideOf(partyState, action);
  const field = side === 'attack' ? 'attackValue' : 'defenseValue';

  if (action.to != null) {
    if (action.delta != null) {
      throw new Error('SET_COMBAT: нужно что-то одно — delta или to');
    }
    const to = Number(action.to);
    if (!Number.isFinite(to) || to < 0) {
      throw new Error('SET_COMBAT: to должно быть неотрицательным числом');
    }
    combat[field] = to;
    return partyState;
  }

  const delta = Number(action.delta);
  if (!Number.isFinite(delta) || delta === 0) {
    throw new Error('SET_COMBAT: нужен ненулевой delta или to');
  }

  const floor = action.floor == null ? null : Number(action.floor);
  if (floor != null && (!Number.isFinite(floor) || floor < 0)) {
    throw new Error('SET_COMBAT: floor должно быть неотрицательным числом');
  }

  const next = (Number(combat[field]) || 0) + delta;
  if (next < 0) {
    if (floor == null) throw new Error(`SET_COMBAT: ${side} не может стать меньше 0`);
    combat[field] = Math.max(floor, next);
    return partyState;
  }

  combat[field] = next;
  return partyState;
};

/**
 * Обмен значений карт боя: «Ледяное зеркало» Снежной королевы — значения атаки и защиты меняются
 * местами, когда боец оппонента стоит на льду. Бой уже вскрыт, но ещё не посчитан (`stage = reveal`),
 * поэтому оба числа берутся из `combat`; карты боя должны быть выложены.
 */
const swapCombatValues = (partyState, action) => {
  const combat = combatAt(partyState, 'reveal');

  const playerId = playerIdOf(partyState, action);
  if (playerId == null || !isCombatParticipant(partyState, playerId)) {
    throw new Error('SET_COMBAT: менять значения боя может только его участник');
  }

  if (combat.attackCard == null || combat.defenseCard == null) {
    throw new Error('SET_COMBAT: для обмена значениями нужны обе карты боя');
  }

  const attack = Number(combat.attackValue) || 0;
  const defense = Number(combat.defenseValue) || 0;
  combat.attackValue = defense;
  combat.defenseValue = attack;
  return partyState;
};

/**
 * Кандидаты выбора — карты руки: принимаем объекты HAND ({ cardId, bonus }) и просто id.
 * Вид карты (зона, владелец, текст) сохраняем: по нему клиент открывает окно руки с настоящими картами,
 * иначе игрок выбирает из строки подписей и не видит, из чьей руки выбор.
 */
const choiceCandidates = candidates => {
  const list = Array.isArray(candidates) ? candidates : [];

  return list
    .map(entry => {
      if (entry == null) return null;
      if (typeof entry === 'object') {
        const cardId = entry.cardId ?? entry.instanceId ?? entry.id;
        if (cardId == null) return null;

        return {
          ...entry,
          cardId: String(cardId),
          optionId: String(entry.optionId ?? cardId),
          bonus: Number(entry.bonus) || 0,
        };
      }

      return { cardId: String(entry), optionId: String(entry), bonus: 0 };
    })
    .filter(Boolean);
};

/**
 * Отметить шаг очереди, который ждал решения игрока: сколько карт ушло на эффект и чем он кончился.
 * Шаг без выбранных карт и без отказа (например, выбор закрыло само правило) считается сработавшим.
 */
const finishWaitingEffect = (partyState, status, cards = null) => {
  const waiting = (partyState.combat?.effects ?? []).find(entry => entry.status === 'waiting');
  if (!waiting) return null;

  waiting.status = status;
  if (cards) waiting.cards = [...(waiting.cards ?? []), ...cards];
  return waiting;
};

/** Закрыть выбор: шаг очереди получает итог, пауза снимается. */
const closeCombatChoice = (partyState, status) => {
  const combat = partyState.combat;
  const choice = combat?.choice;
  if (!choice) return partyState;

  const waiting = finishWaitingEffect(partyState, status, choice.picked);
  if (waiting && choice.pickedCards?.length) {
    waiting.pickedCards = [...(waiting.pickedCards ?? []), ...choice.pickedCards];
  }
  // выбранные карты помним до прогона правил `picked`: окно выбора закрывается прямо здесь, и без
  // этой записи свойство «после выбора» не узнало бы, что выбрали (advanceCombat доиграет его).
  // Шаг помним номером: у одной карты бывает несколько `picked`, и доигрывает только своё свойство
  const picked = choice.picked ?? [];
  if (waiting && choice.source != null && picked.length > 0) {
    combat.choicePicked = {
      cardId: String(choice.source),
      order: waiting.order,
      cards: [...picked],
    };
  }
  combat.choice = null;
  return partyState;
};

/**
 * Пауза боя для перемещения: правило открыло черновик перемещения (`SET_MOVEMENT open`
 * с эффекта карты), значит бой ждёт, пока игрок подвигал бойцов и закончил эффект.
 * Дальше черновик живёт своей жизнью, а пауза помнит, кого и на сколько можно двигать.
 */
export const openMovementChoice = (
  partyState,
  { playerId, source, optional = false, budget = null, fighters = null } = {},
) => {
  const combat = combatForEffect(partyState);
  if (combat.choice) throw new Error('SET_COMBAT: выбор эффекта уже открыт');

  combat.choice = {
    playerId: String(playerId),
    source: source == null ? null : String(source),
    effect: 'movement',
    side: null,
    optional: optional === true,
    budget,
    fighters,
    candidates: [],
    picked: [],
    moves: [],
  };
  return partyState;
};

/** Ходы, сделанные в перемещении от эффекта, переезжают в паузу — по ним считается итог шага. */
export const finishMovementChoice = (partyState, moves = []) => {
  const choice = partyState.combat?.choice;
  if (choice?.effect !== 'movement') return partyState;

  choice.moves = [...(choice.moves ?? []), ...moves];
  return partyState;
};

/**
 * Сторона боя, эффекты которой отменяем. Имена — по картам ('attacker' | 'defender', как в очереди боя),
 * а не по числам: `op: 'value'` меняет число ('attack' | 'defense'), а отмена выключает всю карту.
 * 'self' | 'opponent' считаются от владельца правила.
 */
const targetSideOf = (partyState, action) => {
  const playerId = playerIdOf(partyState, action);
  if (playerId == null || !isCombatParticipant(partyState, playerId)) {
    throw new Error('SET_COMBAT: отменять эффекты может только участник боя');
  }

  const side = action.side;
  if (side === 'attacker' || side === 'defender') return side;

  const isAttacker = String(partyState.combat.attackerPlayerId) === String(playerId);
  const own = isAttacker ? 'attacker' : 'defender';
  const other = isAttacker ? 'defender' : 'attacker';

  if (side === 'self') return own;
  if (side === 'opponent') return other;

  throw new Error(
    `SET_COMBAT: side "${action.side}" (нужны opponent | self | attacker | defender)`,
  );
};

/**
 * Отмена эффектов карты противника («мгновенно»): правила этой стороны в бою больше не разыгрываются —
 * очередь помечает её шаги `cancelled`, числа карты при этом не меняются (отменяются тексты, не значение).
 * Порядок окон решает, что успело сработать: защитник играет раньше, поэтому отмена защитника
 * накрывает все эффекты атакующего, а отмена атакующего — только те его окна, что ещё не разыграны.
 * params: { op: 'cancelEffects', side }
 */
const cancelCombatEffects = (partyState, action) => {
  const combat = combatForEffect(partyState);
  const side = targetSideOf(partyState, action);

  if (combat.cancelled?.[side] !== true) {
    const pending = (combat.effects ?? []).filter(
      step => step.side === side && (step.status === 'pending' || step.status === 'waiting'),
    );
    if (pending.length > 0) {
      const actor = findPlayer(partyState, playerIdOf(partyState, action));
      addStat(actor, 'effectsCancelled', pending.length);
      addStat(actor, 'cardsCancelled', new Set(pending.map(step => String(step.cardId))).size);
    }
  }

  combat.cancelled = { ...(combat.cancelled ?? {}), [side]: true };
  return partyState;
};

/**
 * Сторона числа боя: `attack` | `defense` задают число напрямую, а `self` | `opponent` | `attacker` | `defender` —
 * через карту боя (`targetSideOf`). Так пишется свойство «значение карты оппонента становится 0», которое
 * работает и когда я атакую (речь о защите), и когда атакую меня (речь об атаке).
 */
const valueSideOf = (partyState, action) => {
  if (action.side === 'attack' || action.side === 'defense') return action.side;
  return targetSideOf(partyState, action) === 'attacker' ? 'attack' : 'defense';
};

/** Бой идёт — на любой стадии, где разыгрываются эффекты карт (до расчёта и после него). */
const combatForEffect = partyState => {
  const combat = partyState.combat;
  if (!combat) throw new Error('SET_COMBAT: бой не идёт');
  if (combat.stage !== 'reveal' && combat.stage !== 'close') {
    throw new Error(
      `SET_COMBAT: выбор эффекта доступен до расчёта или после боя (stage "${combat.stage}")`,
    );
  }
  return combat;
};

/**
 * Выбор в бою (пауза): правило карты ждёт решения игрока (например, усилить атаку за сброс карты
 * или заставить врага сбросить карту).
 * `effect` — что делает выбранная карта: `bonus` (её бонус прибавляется к числу боя `side`,
 * только до расчёта) или `discard` (просто уходит в сброс). `actor` — кто выбирает, по умолчанию
 * владелец правила. Сколько карт можно потратить, решает само правило: `max` — предел,
 * без `max` — сколько угодно (выбор закрывает игрок или конец карт в руке).
 * params: { op: 'choice', effect, side?, actor?, candidates, optional?, max?, source? }
 */
const openCombatChoice = (partyState, action) => {
  const combat = combatForEffect(partyState);

  const rulePlayerId = playerIdOf(partyState, action);
  if (rulePlayerId == null || !isCombatParticipant(partyState, rulePlayerId)) {
    throw new Error('SET_COMBAT: выбор эффекта открывает только участник боя');
  }
  if (combat.choice) throw new Error('SET_COMBAT: выбор эффекта уже открыт');

  const actorId = action.actor ?? rulePlayerId;
  if (!isCombatParticipant(partyState, actorId)) {
    throw new Error('SET_COMBAT: выбирать в паузе эффекта может только участник боя');
  }

  const effect = action.effect ?? 'bonus';
  if (effect !== 'bonus' && effect !== 'discard') {
    throw new Error(`SET_COMBAT: effect "${action.effect}" (нужны bonus | discard)`);
  }
  if (effect === 'bonus' && combat.stage !== 'reveal') {
    throw new Error('SET_COMBAT: числа боя меняют только до расчёта');
  }

  const side = action.side;
  if (effect === 'bonus' && side !== 'attack' && side !== 'defense') {
    throw new Error(`SET_COMBAT: side "${action.side}" (нужны attack | defense)`);
  }

  const candidates = choiceCandidates(action.candidates);
  if (candidates.length === 0) {
    throw new Error('SET_COMBAT: нужны candidates (хотя бы одна карта)');
  }

  const max = action.max == null ? null : Math.max(1, Number(action.max) || 1);

  combat.choice = {
    playerId: String(actorId),
    source: action.source == null ? null : String(action.source),
    effect,
    side: effect === 'bonus' ? side : null,
    optional: action.optional === true,
    max,
    used: 0,
    candidates,
    picked: [],
  };
  return partyState;
};

const combatChoiceAt = (partyState, action) => {
  const combat = partyState.combat;
  if (!combat) throw new Error('SET_COMBAT: бой не идёт');

  const choice = combat.choice;
  if (!choice) throw new Error('SET_COMBAT: выбор эффекта не открыт');

  const playerId = playerIdOf(partyState, action);
  if (String(choice.playerId) !== String(playerId)) {
    throw new Error('SET_COMBAT: это чужой выбор эффекта');
  }

  return choice;
};

/**
 * Игрок выбрал карту в паузе эффекта: карта уходит в сброс, а эффект доводит выбор до конца —
 * `bonus` прибавляет её бонус к числу боя, `discard` ничего больше не делает.
 * Если правило не ограничило число карт (`max`), выбор остаётся открытым: можно взять ещё карту
 * или закончить эффект. Выбор закрывается сам, когда предел достигнут или карты кончились.
 * params: { op: 'pick', cardId }
 */
const pickCombatChoice = (partyState, action) => {
  const choice = combatChoiceAt(partyState, action);
  // числа боя меняются только до расчёта, сброс карты работает и в эффектах «после боя»
  const combat =
    choice.effect === 'bonus' ? combatAt(partyState, 'reveal') : combatForEffect(partyState);

  const chosen = choice.candidates.find(entry => String(entry.cardId) === String(action.cardId));
  if (!chosen) {
    throw new Error(`SET_COMBAT: карта "${action.cardId}" не среди кандидатов выбора`);
  }

  const playerId = String(choice.playerId);
  const player = findPlayer(partyState, playerId);
  const card = findCardInZone(player?.hand, action.cardId);
  if (!card) {
    throw new Error(`SET_COMBAT: карты "${action.cardId}" нет в руке`);
  }

  if (choice.effect === 'bonus') {
    const field = choice.side === 'attack' ? 'attackValue' : 'defenseValue';
    combat[field] = Math.max(0, (Number(combat[field]) || 0) + cardBonus(card));
  }

  SET_CARDS(partyState, {
    playerId,
    op: 'move',
    from: 'hand',
    to: 'discard',
    cardIds: [action.cardId],
  });

  choice.used += 1;
  choice.picked = [...choice.picked, String(action.cardId)];
  // вид выбранной карты: «Результат» показывает её как обычную — с типом, значением и бонусом
  choice.pickedCards = [...(choice.pickedCards ?? []), { ...chosen }];
  choice.candidates = choice.candidates.filter(
    entry => String(entry.cardId) !== String(action.cardId),
  );

  const limitReached = choice.max != null && choice.used >= choice.max;
  if (limitReached || choice.candidates.length === 0) {
    return closeCombatChoice(partyState, 'applied');
  }

  return partyState;
};

/**
 * Конец эффекта: игрок больше не тратит карты и не двигает бойцов. Если он уже что-то сделал —
 * эффект сработал, если нет — это отказ (и только у необязательного эффекта).
 */
const skipCombatChoice = (partyState, action) => {
  const choice = combatChoiceAt(partyState, action);
  const used = (Number(choice.used) || 0) + (choice.moves?.length ?? 0);
  if (used === 0 && !choice.optional) {
    throw new Error('SET_COMBAT: от этого эффекта нельзя отказаться');
  }

  return closeCombatChoice(partyState, used > 0 ? 'applied' : 'declined');
};

/**
 * Следующая атака активного игрока получает отложенный бонус хода (`SET_TURN_BONUS { key: 'attack' }`).
 * Применяем после всех `duringCombat`-свойств: это бонус игрока поверх итогового значения карты, а не
 * её свойство; отмена свойств его не снимает. Тратится один раз и только на атаку этого же хода.
 */
const applyTurnAttackBonus = (partyState, combat) => {
  const bonus = Number(partyState.turn?.bonus?.attack) || 0;
  if (bonus <= 0 || String(partyState.turn?.playerId) !== String(combat.attackerPlayerId)) return;
  combat.attackValue = Math.max(0, (Number(combat.attackValue) || 0) + bonus);
  combat.turnAttackBonus = bonus;
  partyState.turn = {
    ...partyState.turn,
    bonus: {
      ...(partyState.turn?.bonus ?? {}),
      attack: 0,
    },
  };
};

/** Числа боя и урон. Точка врезки эффектов «после битвы». */
const resolveCombat = partyState => {
  const combat = combatAt(partyState, 'resolve');

  applyTurnAttackBonus(partyState, combat);

  const outcome = combatOutcome({
    attackValue: combat.attackValue,
    defenseValue: combat.defenseValue,
  });

  // Типы участников пишем в итог: бойца, погибшего в бою, из состояния уже не достать
  // (он уходит в `lost` вместе с клеткой), а свойствам «после битвы» тип нужен —
  // «Слепая ярость» Дороти добивает помощника и задевает его героя.
  const attackerFighter = findFighter(partyState, combat.attackerFighterId).fighter;
  const attackerType = attackerFighter?.type ?? null;
  const targetFighter = findFighter(partyState, combat.targetFighterId).fighter;
  const targetType = targetFighter?.type ?? null;
  const targetHpBefore = Number(targetFighter?.currentHp) || 0;
  // дальность атакующего тоже пишем в итог: свойство «после битвы» может спрашивать,
  // была ли атака ближней, а боец к этому времени уже мог уйти в `lost`. Считаем с поправкой
  // на статусы (`effectiveAttackRange`): «Ослеплённый» дальник бьёт как ближник, и это видно итогу.
  const attackerRange = attackerFighter == null ? null : effectiveAttackRange(attackerFighter);
  const attackDistance =
    attackerFighter?.currentPosition != null && targetFighter?.currentPosition != null
      ? bfsDistance(
          partyState.map?.nodes ?? [],
          attackerFighter.currentPosition,
          targetFighter.currentPosition,
          Math.max(2, Number(attackerRange) || 1),
        )
      : Infinity;

  partyState.lastCombat = {
    attackerPlayerId: String(combat.attackerPlayerId),
    defenderPlayerId: String(combat.defenderPlayerId),
    attackerFighterId: String(combat.attackerFighterId),
    targetFighterId: String(combat.targetFighterId),
    attackerType: attackerType == null ? null : String(attackerType),
    targetType: targetType == null ? null : String(targetType),
    attackerRange: Number.isFinite(attackerRange) ? attackerRange : null,
    attackValue: outcome.attack,
    defenseValue: outcome.defense,
    // бонус следующей атаки из хода, если он применился к этой битве: окно битвы объясняет им +N
    turnAttackBonus: Number(combat.turnAttackBonus) || 0,
    combatDamage: outcome.combatDamage,
    winner: outcome.winner,
    winnerPlayerId:
      outcome.winner === 'attacker'
        ? String(combat.attackerPlayerId)
        : String(combat.defenderPlayerId),
    defendedWithCard: Boolean(combat.defendedWithCard),
    attackCardId: cardKey(combat.attackCard),
    defenseCardId: combat.defenseCard == null ? null : cardKey(combat.defenseCard),
    // обе карты битвы раскрыты в момент расчёта — запись боя сама несёт их: по одним ключам
    // окно вскрытия не может их найти (снимок боя сделан до действия, карты тогда были в руке)
    attackCard: combat.attackCard == null ? null : { ...combat.attackCard },
    defenseCard: combat.defenseCard == null ? null : { ...combat.defenseCard },
  };

  const attacker = findPlayer(partyState, combat.attackerPlayerId);
  const defender = findPlayer(partyState, combat.defenderPlayerId);
  const dealt = outcome.combatDamage > 0 ? Math.min(targetHpBefore, outcome.combatDamage) : 0;

  if (outcome.combatDamage > 0) {
    SET_HEALTH(partyState, {
      fighterId: combat.targetFighterId,
      delta: -outcome.combatDamage,
      // урон боя наносит атакующий, а не действующий игрок: по этому playerId `SET_HEALTH` помечает
      // его бойца флагом «наносил урон в этом ходу» (`shared/helpers/damage.js`): удар в чужом ходу
      // не должен записываться защитнику-герою (так срабатывает «Взвешивание сердца» Анубиса)
      playerId: combat.attackerPlayerId,
      // Бойца-убийцу записываем отдельно: последний удар мог нанести и помощник, а имя для окна
      // итогов должно быть его, а не героя-владельца.
      sourceFighterId: combat.attackerFighterId,
    });
  }

  if (dealt > 0) {
    maxStat(attacker, 'maxAttackDamage', dealt);
    if (combat.attackCard != null) noteCardDamage(attacker, combat.attackCard, dealt);
    if (Number.isFinite(attackDistance) && attackDistance > 1) {
      addStat(attacker, 'rangedDamageDealt', dealt);
    }
  }

  const blocked = Math.max(0, outcome.attack - outcome.combatDamage);
  if (blocked > 0) maxStat(defender, 'maxBlocked', blocked);
  if (
    combat.defenseCard != null &&
    targetHpBefore > 0 &&
    targetHpBefore <= outcome.attack &&
    targetHpBefore > outcome.combatDamage
  ) {
    noteCardSave(defender, combat.defenseCard, blocked);
  }

  // Счётчики партии: разыгранные карты и исход битвы — их показывает окно итогов
  // (`shared/helpers/results.js`). Считаем здесь, потому что только тут известно, что бой состоялся:
  // отменённый бой карты тоже сбрасывает, но разыгранными они не были.
  noteCardPlayed(attacker, combat.attackCard);
  noteCardPlayed(defender, combat.defenseCard);
  const won = outcome.winner === 'attacker' ? attacker : defender;
  const lost = outcome.winner === 'attacker' ? defender : attacker;
  addStat(won, 'combatsWon', 1);
  addStat(lost, 'combatsLost', 1);
  addStat(attacker, 'combatsAsAttacker', 1);
  if (outcome.winner === 'defender') addStat(attacker, 'combatsLostAsAttacker', 1);
  if (outcome.winner === 'defender') {
    addStat(defender, 'defensesWon', 1);
    addStat(defender, 'defenseStreak', 1);
    maxStat(defender, 'maxDefenseStreak', Number(defender?.stats?.defenseStreak) || 0);
  } else {
    addStat(defender, 'defenseStreak', -(Number(defender?.stats?.defenseStreak) || 0));
  }

  combat.stage = 'close';
  return partyState;
};

/**
 * Разыгранные карты боя уходят в сброс владельцев.
 * Возвращённую карту (например, «Вечный огонь» ифрита: `RECALL_PLAYED_CARD` в окне «после битвы»)
 * закрытие боя не сбрасывает — она уже ушла в руку владельца, и в бою помечена как `recalled`.
 */
const discardCombatCards = (partyState, combat) => {
  const putToDiscard = (playerId, card) => {
    const owner = findPlayer(partyState, playerId);
    if (owner) takeCardFromZone(owner.hand, cardKey(card));
    SET_CARDS(partyState, {
      playerId,
      op: 'put',
      to: 'discard',
      cards: [card],
    });
  };
  if (combat.attackCard && combat.recalled?.attackCard !== true) {
    putToDiscard(combat.attackerPlayerId, combat.attackCard);
  }
  if (combat.defenseCard && combat.recalled?.defenseCard !== true) {
    putToDiscard(combat.defenderPlayerId, combat.defenseCard);
  }
};

const fighterOwnerOf = (partyState, fighterId) => {
  for (const player of partyState.players ?? []) {
    const owned = [...(player.fighters ?? []), ...(player.lost ?? [])].some(
      fighter => String(fighter.id) === String(fighterId),
    );
    if (owned) return player;
  }
  return null;
};

/** Максимум урона, полученного игроком за одну битву: свойства, лечение и урон карты. */
const noteBattleDamageTaken = (partyState, combat) => {
  const received = new Map();
  const add = (playerId, amount) => {
    if (playerId == null || amount === 0) return;
    const key = String(playerId);
    received.set(key, (received.get(key) ?? 0) + amount);
  };

  for (const step of combat.effects ?? []) {
    for (const hit of step.hurt ?? []) {
      const owner = fighterOwnerOf(partyState, hit.fighterId);
      if (owner) add(owner.id, Number(hit.amount) || 0);
    }
    for (const heal of step.heal ?? []) {
      const owner = fighterOwnerOf(partyState, heal.fighterId);
      if (owner) add(owner.id, -(Number(heal.amount) || 0));
    }
  }

  const cardDamage = Math.max(0, Number(partyState.lastCombat?.combatDamage) || 0);
  if (cardDamage > 0 && partyState.lastCombat?.defenderPlayerId != null) {
    add(partyState.lastCombat.defenderPlayerId, cardDamage);
  }

  for (const player of partyState.players ?? []) {
    const total = received.get(String(player.id)) ?? 0;
    if (total > 0) maxStat(player, 'maxDamageTakenBattle', total);
  }
};

/** Закрытие боя: разыгранные карты уходят в сброс владельцев, бой снимается. */
const closeCombat = partyState => {
  const combat = combatAt(partyState, 'close');

  noteBattleDamageTaken(partyState, combat);
  discardCombatCards(partyState, combat);
  // Отчёт боя: разрешённая очередь свойств остаётся в `lastCombat` — видно, что сработало, что отменили
  // и от чего отказались. `combat` дальше снимается, поэтому статусы шагов сохраняем здесь.
  if (partyState.lastCombat) {
    partyState.lastCombat = {
      ...partyState.lastCombat,
      effects: (combat.effects ?? []).map(step => ({ ...step })),
      health: Object.fromEntries([...healthStats(partyState)].map(([id, info]) => [id, info])),
    };
  }
  partyState.combat = null;
  // раскрытые карты — публичный снимок этой битвы: бой кончился, снимок снимается
  partyState.reveal = null;
  /**
   * Итог битвы ждёт закрытия окна: пока игрок не нажал «Закрыть», действие не закончено — ход остаётся
   * за атакующим, счётчик действий показывает несписанную единицу, и только `UI_CLOSE_BATTLE` отдаёт ход.
   */
  partyState.awaitingBattleClose = {
    playerId: String(partyState.turn?.playerId ?? combat.attackerPlayerId),
    attackerPlayerId: String(combat.attackerPlayerId),
    defenderPlayerId: String(combat.defenderPlayerId),
  };
  return partyState;
};

/**
 * Отмена боя на любой стадии: например, участник сдался. Карты просто уходят в сброс,
 * числа и урон не считаются, lastCombat не трогаем — бой не состоялся.
 */
const cancelCombat = (partyState, action) => {
  const combat = partyState.combat;
  if (!combat) return partyState;

  const playerId = playerIdOf(partyState, action);
  if (playerId != null && !isCombatParticipant(partyState, playerId)) {
    throw new Error('SET_COMBAT: отменить бой может только его участник');
  }

  discardCombatCards(partyState, combat);
  partyState.combat = null;
  partyState.reveal = null;
  return partyState;
};

/**
 * SET_COMBAT — бой: объявление (open → attacker → target), защита (defense), вскрытие (reveal),
 * правка числа эффектом боя (value), обмен значений карт (swapValues), отмена эффектов карты противника
 * (cancelEffects), выбор эффекта (choice → pick | skip), числа и урон (resolve), закрытие боя (close)
 * и отмена (cancel).
 * params: { op, playerId?, cardId?, fighterId?, side?, delta?, to?, effect?, actor?, candidates?, optional?, max?, source? }
 */
export const SET_COMBAT = (partyState, action = {}) => {
  const op = action.op ?? 'open';
  if (op === 'open') return openCombat(partyState, action);
  if (op === 'attacker') return pickCombatAttacker(partyState, action);
  if (op === 'target') return pickCombatTarget(partyState, action);
  if (op === 'defense') return setDefense(partyState, action);
  if (op === 'replaceDefense') return replaceDefense(partyState, action);
  if (op === 'reveal') return revealCombat(partyState);
  if (op === 'value') return setCombatValue(partyState, action);
  if (op === 'swapValues') return swapCombatValues(partyState, action);
  if (op === 'cancelEffects') return cancelCombatEffects(partyState, action);
  if (op === 'choice') return openCombatChoice(partyState, action);
  if (op === 'pick') return pickCombatChoice(partyState, action);
  if (op === 'skip') return skipCombatChoice(partyState, action);
  if (op === 'resolve') return resolveCombat(partyState);
  if (op === 'close') return closeCombat(partyState);
  if (op === 'cancel') return cancelCombat(partyState, action);
  throw new Error(
    `SET_COMBAT: op "${op}" (нужны open | attacker | target | defense | replaceDefense | reveal | value | swapValues | cancelEffects | choice | pick | skip | resolve | close | cancel)`,
  );
};

export default SET_COMBAT;
