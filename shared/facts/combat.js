import { cardBonus } from '#shared/helpers/cards.js';
import { findFighter } from '#shared/helpers/base.js';
import { effectiveAttackRange } from '#shared/constants/statuses.js';

/**
 * COMBAT — снимок lastCombat: проверка победителя и выбор бойца.
 *
 * params.winner (проверка, необязательно):
 * - 'self'       — победил ctx.player (тот, чью карту или способность прогоняем)
 * - 'opponent'   — победил не ctx.player
 * - 'attacker' | 'defender' — победила роль в бою
 * - { playerId } — победил этот игрок
 *
 * params.player (значение — id игрока, необязательно):
 * - 'self' | 'opponent' — участник боя со стороны ctx.player и его противник;
 * - 'attacker' | 'defender' — сторона боя.
 * Если бой ещё открыт (эффект «во время битвы»), стороны берутся из него: итог к этому моменту не посчитан,
 * а противник в этой битве уже известен.
 *
 * params.effects (значение — число правил карты этой стороны, необязательно):
 * - 'self' | 'opponent' — карта владельца правила и карта противника;
 * - 'attacker' | 'defender' — сторона боя. С `min` читается как «у карты есть эффекты».
 *
 * params.bonus (значение — усиление карты стороны, необязательно): та же четвёрка сторон,
 * `value` — число усиления (0, если усиления нет), `ok` — была ли карта. Так «Саван» берёт
 * усиление карты, которой напали: `COMBAT { bonus: 'opponent' }, var: 'bonus'`.
 *
 * params.role (проверка, необязательно): 'attacker' | 'defender' — роль ctx.player в этой битве.
 * Нужна свойствам, которые отличают удар от защиты: «в защиту значение карты противника −1».
 *
 * params.range (проверка, необязательно): дальность атаки атакующего бойца (`attackRange`).
 * Читается вместе с `role`: «Ифрит защищается от ближней атаки» — `role: 'defender', range: 1`.
 * У завершённого боя дальность записана в `lastCombat.attackerRange` (атакующий мог погибнуть).
 *
 * params.select (значение → список fighterId, необязательно):
 * - 'attacker' — attackerFighterId
 * - 'target'   — атакованный боец (targetFighterId): герой или помощник, кого выбрали целью
 * - 'self'     — свой боец в этом бою (у атакующего атакующий, у защитника — тот, кого били)
 * - 'opponent' — боец противника в этом бою (у атакующего — цель, у защитника — атакующий)
 * - 'winner'   — боец победившей стороны
 * - 'loser'    — боец проигравшей стороны
 *
 * params.type (проверка, необязательно): 'hero' | 'assistant' — тип бойца, выбранного `select`.
 * У живого бойца тип берётся из состояния, у погибшего — из записи боя (`lastCombat.targetType`
 * и `lastCombat.attackerType`): в `lost` бойца по id уже не найти, а свойствам «после битвы» тип нужен
 * («Слепая ярость» Дороти добивает помощника и задевает его героя).
 *
 * Без winner и select: ok, если lastCombat есть; value = null.
 */
const matchWinner = (lastCombat, winner, ctx) => {
  if (winner == null || winner === '') return true;

  if (typeof winner === 'object' && winner.playerId != null) {
    return String(lastCombat.winnerPlayerId) === String(winner.playerId);
  }

  const key = String(winner);
  if (key === 'attacker' || key === 'defender') {
    return String(lastCombat.winner) === key;
  }

  const selfId = ctx.player?.id;
  if (selfId == null) return false;
  if (key === 'self') {
    return String(lastCombat.winnerPlayerId) === String(selfId);
  }
  if (key === 'opponent') {
    return String(lastCombat.winnerPlayerId) !== String(selfId);
  }

  throw new Error(
    `fact COMBAT: неизвестный winner "${key}" (self|opponent|attacker|defender|{ playerId })`,
  );
};

/** Боец владельца правила в этом бою: у атакующего — атакующий, у защитника — тот, кого били. */ const ownFighterId =
  (lastCombat, ctx) => {
    const selfId = ctx.player?.id ?? ctx.playerId ?? null;
    if (selfId == null) return null;
    if (String(lastCombat.attackerPlayerId) === String(selfId)) {
      return lastCombat.attackerFighterId;
    }
    if (String(lastCombat.defenderPlayerId) === String(selfId)) {
      return lastCombat.targetFighterId;
    }
    return null;
  };

/** Боец противника в этом бою: у атакующего — цель, у защитника — атакующий. */
const otherFighterId = (lastCombat, ctx) => {
  const selfId = ctx.player?.id ?? ctx.playerId ?? null;
  if (selfId == null) return null;
  if (String(lastCombat.attackerPlayerId) === String(selfId)) {
    return lastCombat.targetFighterId;
  }
  if (String(lastCombat.defenderPlayerId) === String(selfId)) {
    return lastCombat.attackerFighterId;
  }
  return null;
};

const fighterIdForSelect = (battle, select, ctx) => {
  const key = String(select);
  if (key === 'attacker') return battle.attackerFighterId;
  if (key === 'target') return battle.targetFighterId;
  if (key === 'self') return ownFighterId(battle, ctx);
  if (key === 'opponent') return otherFighterId(battle, ctx);

  // Исход боя: у открытого боя (`state.combat`) поля `winner` ещё нет — его пишет только расчёт,
  // в `lastCombat`. Пока исхода нет, «победивший» и «проигравший» неизвестны: молчим, а не отдаём
  // бойца наугад (иначе winner и loser менялись бы местами).
  const winner = battle.winner ?? ctx.state?.lastCombat?.winner ?? null;
  if (winner == null) return null;

  const winnerIsAttacker = String(winner) === 'attacker';
  if (key === 'winner') {
    return winnerIsAttacker ? battle.attackerFighterId : battle.targetFighterId;
  }
  if (key === 'loser') {
    return winnerIsAttacker ? battle.targetFighterId : battle.attackerFighterId;
  }

  throw new Error(
    `fact COMBAT: неизвестный select "${key}" (attacker|target|self|opponent|winner|loser)`,
  );
};

/** Тип участника боя из записи (`lastCombat`): у открытого боя полей типа нет, там смотрим состояние. */
const recordedType = (record, fighterId) => {
  if (record == null) return null;
  if (String(record.targetFighterId) === String(fighterId)) return record.targetType ?? null;
  if (String(record.attackerFighterId) === String(fighterId)) return record.attackerType ?? null;
  return null;
};

/** Кто из участников боя: значение — id игрока, а не список (как NEXT_PLAYER). */
const playerIdForSide = (lastCombat, side, ctx) => {
  const key = String(side);
  if (key === 'attacker') return lastCombat.attackerPlayerId;
  if (key === 'defender') return lastCombat.defenderPlayerId;

  const selfId = ctx.player?.id ?? ctx.playerId ?? null;
  if (selfId == null) return null;

  const isAttacker = String(lastCombat.attackerPlayerId) === String(selfId);
  const isDefender = String(lastCombat.defenderPlayerId) === String(selfId);

  if (key === 'self') return isAttacker || isDefender ? String(selfId) : null;
  if (key === 'opponent') {
    if (isAttacker) return lastCombat.defenderPlayerId;
    if (isDefender) return lastCombat.attackerPlayerId;
    return null;
  }

  throw new Error(`fact COMBAT: неизвестный player "${key}" (self|opponent|attacker|defender)`);
};

/** Ключ карты владельца правила в текущем бою. */
const ownCardKey = (combat, ctx) => {
  const selfId = ctx.player?.id ?? ctx.playerId ?? null;
  if (selfId == null) return null;
  if (String(combat.attackerPlayerId) === String(selfId)) return 'attackCard';
  if (String(combat.defenderPlayerId) === String(selfId)) return 'defenseCard';
  return null;
};

/**
 * Сколько правил у карты стороны в текущем бою. Нужно эффектам отмены: если у карты противника
 * нет ни одного эффекта, отменять нечего (`COMBAT { effects: 'opponent' }, min: 1`).
 */
const effectsCountFor = (state, ctx, side) => {
  const combat = state?.combat;
  if (!combat) return 0;

  const key = String(side);
  if (key === 'attacker') return (combat.attackCard?.rules ?? []).length;
  if (key === 'defender') return (combat.defenseCard?.rules ?? []).length;

  const ownKey = ownCardKey(combat, ctx);
  if (ownKey == null) return 0;
  if (key === 'self') return (combat[ownKey]?.rules ?? []).length;
  if (key === 'opponent') {
    const other = ownKey === 'attackCard' ? 'defenseCard' : 'attackCard';
    return (combat[other]?.rules ?? []).length;
  }

  throw new Error(`fact COMBAT: неизвестный effects "${key}" (self|opponent|attacker|defender)`);
};

/**
 * Усиление карты стороны в открытом бою. Значение — число (усиление карты), `ok` — была ли карта
 * и попала ли она в границы `min`/`max`/`over`/`under`.
 * Стороны те же, что у `effects`: `self` | `opponent` | `attacker` | `defender`.
 * Так работает «Саван»: его значение становится равным усилению карты, которой напали.
 * А границы сравнивают усиления сторон — «Помилование» против «Наказания» в суде Анубиса.
 */
const bonusCardFor = (combat, side, ctx) => {
  const key = String(side);
  if (key === 'attacker') return combat.attackCard ?? null;
  if (key === 'defender') return combat.defenseCard ?? null;

  const ownKey = ownCardKey(combat, ctx);
  if (ownKey == null) return null;
  if (key === 'self') return combat[ownKey] ?? null;
  if (key === 'opponent') {
    return combat[ownKey === 'attackCard' ? 'defenseCard' : 'attackCard'] ?? null;
  }

  throw new Error(`fact COMBAT: неизвестный bonus "${key}" (self|opponent|attacker|defender)`);
};

/**
 * Источник сторон боя: открытый бой (итога ещё нет, но участники известны) — для правил «во время битвы»
 * с `params.player`; иначе итог последнего боя. Итог без победителя сторонами не считается.
 */
const battleFor = (state, wantsCurrent) => {
  if (wantsCurrent && state?.combat) return state.combat;

  const lastCombat = state?.lastCombat;
  return lastCombat && lastCombat.winner != null ? lastCombat : null;
};

/** Дальность атаки атакующего: у живого бойца из состояния, у завершённого боя — из записи. */
const attackerRangeOf = (state, battle) => {
  const recorded = Number(battle?.attackerRange);
  if (Number.isFinite(recorded)) return recorded;
  const fighter = findFighter(state, battle?.attackerFighterId).fighter;
  // с поправкой на статусы: «Ослепление» делает любую атаку ближней
  return fighter == null ? null : effectiveAttackRange(fighter);
};

export const COMBAT = (ctx, params = {}) => {
  // «есть ли эффекты у карты стороны» читается и до расчёта чисел: итог боя тут не нужен
  if (params.effects != null && params.effects !== '') {
    const count = effectsCountFor(ctx.state, ctx, params.effects);
    return { ok: params.min == null || count >= Number(params.min), value: count };
  }

  // усиление карты боя: значение — число, которое подставляют в `SET_COMBAT { op: 'value', to: '$bonus' }`
  if (params.bonus != null && params.bonus !== '') {
    const combat = ctx.state?.combat ?? null;
    if (!combat) return { ok: false, value: 0 };
    const card = bonusCardFor(combat, params.bonus, ctx);
    const value = cardBonus(card ?? {});
    const bounds = ['min', 'max', 'over', 'under'].filter(
      key => params[key] != null && params[key] !== '',
    );
    const within = bounds.every(key => {
      const limit = Number(params[key]);
      if (!Number.isFinite(limit)) throw new Error(`fact COMBAT: bonus ${key} должен быть числом`);
      if (key === 'min') return value >= limit;
      if (key === 'max') return value <= limit;
      if (key === 'over') return value > limit;
      return value < limit;
    });
    return { ok: card != null && within, value };
  }

  // победитель — свойство завершённого боя: его читаем из итога, а не из открытого боя
  if (params.winner != null && params.winner !== '') {
    const lastCombat = ctx.state?.lastCombat;
    if (!lastCombat || !matchWinner(lastCombat, params.winner, ctx)) {
      return { ok: false, value: null };
    }
  }

  // Участники: у эффекта «во время битвы» итога ещё нет, но открытый бой знает свои стороны —
  // «противник» здесь тот, чей боец стоит против меня в этой битве (в 2v2 — не его напарник).
  // Открытый бой нужен формам, которые спрашивают бойцов и стороны (`select`, `player`): раньше
  // `select` читал только итог, а тот сбрасывается объявлением атаки — свойства «во время битвы»
  // не видели бойцов. Проверка «бой вообще был» (факт без параметров) по-прежнему смотрит на итог.
  const wantsCurrent =
    (params.player != null && params.player !== '') ||
    (params.select != null && params.select !== '') ||
    (params.role != null && params.role !== '') ||
    (params.range != null && params.range !== '');
  const battle = battleFor(ctx.state, wantsCurrent);
  if (!battle) return { ok: false, value: null };

  // роль владельца правила в бою: «в защиту одно свойство, в атаку другое» (карта «Счёт ударов»)
  if (params.role != null && params.role !== '') {
    const wanted = String(params.role);
    if (wanted !== 'attacker' && wanted !== 'defender') {
      throw new Error(`fact COMBAT: неизвестный role "${wanted}" (нужны attacker | defender)`);
    }
    const selfId = ctx.player?.id ?? ctx.playerId ?? null;
    if (selfId == null) return { ok: false, value: null };

    const role =
      String(battle.attackerPlayerId) === String(selfId)
        ? 'attacker'
        : String(battle.defenderPlayerId) === String(selfId)
          ? 'defender'
          : null;

    if (params.range != null && params.range !== '') {
      const wantedRange = Number(params.range);
      if (!Number.isFinite(wantedRange) || wantedRange < 1) {
        throw new Error(`fact COMBAT: неверный range "${params.range}" (нужно число от 1)`);
      }
      const range = attackerRangeOf(ctx.state, battle);
      if (range == null || range !== wantedRange) return { ok: false, value: role };
    }

    return { ok: role === wanted, value: role };
  }

  if (params.player != null && params.player !== '') {
    const playerId = playerIdForSide(battle, params.player, ctx);
    return playerId == null || playerId === ''
      ? { ok: false, value: null }
      : { ok: true, value: String(playerId) };
  }

  if (params.select == null || params.select === '') {
    return { ok: true, value: null };
  }

  const fighterId = fighterIdForSelect(battle, params.select, ctx);
  if (fighterId == null || fighterId === '') {
    return { ok: false, value: [] };
  }

  // тип бойца из этого боя: у живого спрашиваем состояние, у погибшего — запись боя
  // (открытый бой типов не хранит, поэтому смотрим и в итог последнего боя)
  if (params.type != null && params.type !== '') {
    const alive = findFighter(ctx.state, fighterId).fighter;
    const type =
      alive?.type ??
      recordedType(battle, fighterId) ??
      recordedType(ctx.state?.lastCombat, fighterId) ??
      null;
    if (type == null || String(type) !== String(params.type)) {
      return { ok: false, value: [] };
    }
  }

  return { ok: true, value: [String(fighterId)] };
};

export default COMBAT;
