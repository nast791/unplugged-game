import {
  findCardInZone,
  findFighter,
  findOwnedFighter,
  findPlayer,
  isEnemyPlayer,
} from '#shared/helpers/base.js';
import { bfsDistance } from '#shared/helpers/board.js';
import {
  cardKey,
  fighterMatchesCard,
  hasFighterForCard,
  isAttackCard,
  isDefenseCard,
} from '#shared/helpers/cards.js';
import { combatMoments } from '#shared/constants/moments.js';
import { effectiveAttackRange } from '#shared/constants/statuses.js';
import { handCards } from '#shared/helpers/turn.js';

/** Боец, который может действовать: жив и стоит на клетке. */
const isReady = fighter =>
  Boolean(fighter) && fighter.currentPosition != null && Number(fighter.currentHp) > 0;

const enemiesOf = (partyState, playerId) => {
  const out = [];
  for (const other of partyState?.players ?? []) {
    if (!isEnemyPlayer(partyState, playerId, other)) continue;
    for (const fighter of other.fighters ?? []) {
      if (isReady(fighter)) out.push({ player: other, fighter });
    }
  }
  return out;
};

/**
 * Достаёт ли атакующий цель: только по `attackRange` (BFS-расстояние не больше дальности) — с поправкой
 * на статусы бойца (`effectiveAttackRange`: «Ослепление» оставляет ему одну клетку).
 * Дальность 1 — ближний бой, больше — дальник; оба считаются одинаково, отдельного признака
 * «дальнего боя» нет (решение владельца: дальник тоже ориентируется на attackRange).
 */
const canReach = (partyState, attacker, fighter) => {
  const range = effectiveAttackRange(attacker);
  return (
    bfsDistance(
      partyState.map?.nodes ?? [],
      attacker.currentPosition,
      fighter.currentPosition,
      range,
    ) <= range
  );
};

/**
 * Бойцы игрока, которые могут атаковать этой картой.
 * Привязка `card.fighter` сужает выбор: это может быть id бойца, группа помощников (три Гарпии)
 * или 'any' — без привязки. Группу как id подставлять нельзя: у Гарпий свои id (`harpies_1..3`).
 */
export const attackCandidates = (partyState, playerId, card) => {
  if (!isAttackCard(card)) return [];

  const player = findPlayer(partyState, playerId);
  if (!player) return [];

  const enemies = enemiesOf(partyState, playerId);

  return (player.fighters ?? [])
    .filter(isReady)
    .filter(fighter => fighterMatchesCard(fighter, card))
    .filter(fighter => enemies.some(entry => canReach(partyState, fighter, entry.fighter)))
    .map(fighter => ({
      fighterId: String(fighter.id),
      playerId: String(player.id),
      name: fighter.name || fighter.id,
    }));
};

/** Цели, которых выбранный боец достаёт своей attackRange. */
export const attackTargets = (partyState, playerId, attackerFighterId) => {
  const { fighter: attacker } = findOwnedFighter(partyState, playerId, attackerFighterId);
  if (!isReady(attacker)) return [];

  return enemiesOf(partyState, playerId)
    .filter(entry => canReach(partyState, attacker, entry.fighter))
    .map(entry => ({
      fighterId: String(entry.fighter.id),
      playerId: String(entry.player.id),
      name: entry.fighter.name || entry.fighter.id,
    }));
};

/** Стороны боя в порядке разыгрывания эффектов: сначала защитник, потом атакующий. */
export const combatSides = [
  { side: 'defender', playerKey: 'defenderPlayerId', cardKey: 'defenseCard' },
  { side: 'attacker', playerKey: 'attackerPlayerId', cardKey: 'attackCard' },
];

/**
 * Очередь эффектов боя: по моментам боя (immediately → duringCombat → afterCombat), по сторонам
 * (защитник → атакующий) и по правилам карты — **шаг на каждое правило**. Шаг на правило нужен потому,
 * что правило может открыть паузу (выбор, перемещение) и ждать её конца, а следующее правило того же
 * момента начинается своим шагом: два ожидания в одном шаге не уживаются (сначала толчок бойца
 * противника, потом выбор). В очередь попадают только карты, у которых в этом моменте
 * есть правило. `ruleOrder` — номер правила в карте: окно битвы держит по нему свойства в порядке
 * карты, а не по моментам. Статус шага: pending → applied | skipped | waiting | declined | cancelled.
 */
export const buildCombatEffects = combat => {
  const effects = [];

  for (const moment of combatMoments) {
    for (const entry of combatSides) {
      const card = combat?.[entry.cardKey];
      const sources = (card?.rules ?? [])
        .map((rule, ruleOrder) => ({ rule, ruleOrder }))
        .filter(entry => entry.rule.moment === moment);
      if (sources.length === 0) continue;
      const rules = sources.map(entry => entry.rule);

      const playerId = combat[entry.playerKey];

      // Ветки одного свойства (`property`) идут одним шагом: у свойства с ветками в окне битвы одна
      // строка, а не по строке на ветку, и текст в ней — той ветки, что сработала.
      const groups = [];
      for (let index = 0; index < rules.length; index += 1) {
        const rule = rules[index];
        const last = groups[groups.length - 1];
        if (rule.property != null && last?.property === rule.property) {
          last.rules.push(index);
          continue;
        }
        groups.push({
          property: rule.property ?? null,
          ruleOrder: sources[index].ruleOrder,
          rules: [index],
        });
      }

      for (const group of groups) {
        const only = group.rules.length === 1 ? rules[group.rules[0]] : null;
        effects.push({
          order: effects.length + 1,
          moment,
          side: entry.side,
          cardId: cardKey(card),
          playerId: playerId == null ? null : String(playerId),
          status: 'pending',
          // номер правила в карте: по нему окно битвы держит свойства в порядке карты
          ruleOrder: group.ruleOrder,
          // ветки одного свойства разыгрываются одним шагом: порядок правил нужен, чтобы
          // прогон знал все ветки, а в строке осталась та, чьи условия сошлись
          ...(group.rules.length > 1 ? { rules: [...group.rules] } : {}),
          ...(only?.text ? { text: only.text } : {}),
        });
      }
    }
  }

  return effects;
};

/**
 * Ключи уже отработавших шагов очереди: сторона + момент + карта + номер шага внутри этой группы.
 * Нужно замене защиты: очередь пересобирается под новую карту, а уже сыгранные шаги повторять нельзя.
 */
export const consumedEffectKeys = effects => {
  const seen = new Map();
  const done = new Set();

  for (const entry of effects ?? []) {
    const key = `${entry.side}|${entry.moment}|${entry.cardId}`;
    const index = seen.get(key) ?? 0;
    seen.set(key, index + 1);
    if (entry.status !== 'pending' && entry.status !== 'waiting') done.add(`${key}|${index}`);
  }

  return done;
};

/** Пометить в пересобранной очереди шаги, которые уже отработали в прежней: они не повторяются. */
export const restoreConsumedEffects = (effects, done) => {
  const seen = new Map();

  for (const entry of effects) {
    const key = `${entry.side}|${entry.moment}|${entry.cardId}`;
    const index = seen.get(key) ?? 0;
    seen.set(key, index + 1);
    if (done.has(`${key}|${index}`)) entry.status = 'applied';
  }

  return effects;
};

/**
 * Карты руки, которыми игрок может защититься в открытом бою: тип подходит (защита или гибрид)
 * и карта — за того бойца, которого атакуют. Нужна и фазе защиты, и замене защиты
 * («Амат разрывает»): экшен сам решает, есть ли защитнику чем меняться.
 */
export const defenseCardIds = (partyState, playerId) => {
  const target = partyState?.combat?.targetFighterId;
  const defender = target == null ? null : (findFighter(partyState, target).fighter ?? null);

  return handCards(partyState, playerId)
    .filter(isDefenseCard)
    .filter(card => fighterMatchesCard(defender, card))
    .map(cardKey);
};

/** Участвует ли игрок в текущем бою (атакующий или защитник). */
export const isCombatParticipant = (partyState, playerId) => {
  const combat = partyState?.combat;
  if (!combat || playerId == null) return false;
  return [combat.attackerPlayerId, combat.defenderPlayerId].some(
    id => id != null && String(id) === String(playerId),
  );
};

/** Владелец места: аккаунт подписывает свои места одним именем (лобби ставит туда ник игрока). */
const humanOwnerKey = player => {
  const name = String(player?.name ?? '').trim();
  return name ? `owner:${name}` : `seat:${player?.id}`;
};

/**
 * Места единственного аккаунта-человека за столом, если остальные места — компьютеры (партия «один
 * человек против ботов»). Один аккаунт берёт несколько героев — это места с одним именем, поэтому
 * считаем владельцев, а не места: раньше аккаунт с двумя героями не считался единственным, и кнопки
 * «Закрыть» у него не было вовсе (замечание владельца).
 *
 * Такой игрок закрывает **любой** итог боя, в том числе бой двух ботов: иначе окно закрывал бы таймер
 * компьютера, и человек ждал бы чужого клика (просьба владельца).
 *
 * Пусто — людей за столом не один владелец или компьютеров нет: у такого боя свой хозяин.
 */
export const soleHumanPlayerIds = (players = []) => {
  const list = players ?? [];
  const humans = list.filter(player => String(player?.control ?? 'human') !== 'ai');
  const bots = list.filter(player => String(player?.control) === 'ai');
  if (humans.length === 0 || bots.length === 0) return [];

  const owners = new Map();
  for (const player of humans) {
    const key = humanOwnerKey(player);
    const ids = owners.get(key) ?? [];
    ids.push(String(player.id));
    owners.set(key, ids);
  }

  return owners.size === 1 ? [...owners.values()][0] : [];
};

/** Стороны боя по записи ожидания закрытия. */
const battleSidesOf = pending => {
  if (pending == null) return [];
  return [pending.attackerPlayerId, pending.defenderPlayerId]
    .filter(id => id != null)
    .map(String);
};

/**
 * Кто может закрыть итог битвы: человек в бою или единственный аккаунт-человек за столом (он закрывает
 * любой итог, в том числе бой двух компьютеров). Место компьютера подписано `control: 'ai'`.
 */
export const battleClosesByHuman = (pending, players = []) => {
  if (pending == null) return false;
  if (soleHumanPlayerIds(players).length > 0) return true;

  const seats = battleSidesOf(pending);
  if (seats.length === 0) return false;

  return seats.some(id => {
    const seat = (players ?? []).find(player => String(player?.id) === String(id));
    return String(seat?.control ?? 'human') !== 'ai';
  });
};

/** Итог боя по числам карт: урон = атака − защита, победитель по урону. */
export const combatOutcome = ({ attackValue = 0, defenseValue = 0 } = {}) => {
  const attack = Math.max(0, Number(attackValue) || 0);
  const defense = Math.max(0, Number(defenseValue) || 0);
  const combatDamage = Math.max(0, attack - defense);
  return {
    attack,
    defense,
    combatDamage,
    winner: combatDamage > 0 ? 'attacker' : 'defender',
  };
};

/** Почему атаку нельзя объявить; null — можно. */
export const attackRejection = (partyState, playerId, cardId) => {
  if (partyState.combat) return 'бой уже идёт';

  const player = findPlayer(partyState, playerId);
  if (!player) return `игрок ${playerId} не найден`;

  const card = findCardInZone(player.hand, cardId);
  if (!card) return `карты ${cardId} нет в руке`;
  if (!isAttackCard(card)) return `карта ${cardId} не атакует`;
  if (!hasFighterForCard(partyState, playerId, card)) {
    return `карта ${cardId} привязана к бойцу, которого нет на поле`;
  }
  if (attackCandidates(partyState, playerId, card).length === 0) {
    return 'никто из бойцов не достаёт врага этой картой';
  }

  return null;
};
