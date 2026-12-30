import { findPlayer, isEnemyPlayer } from '#shared/helpers/base.js';

/**
 * Счётчики партии: урон, бои, карты, счёт выбывания.
 *
 * Считаются **в движке**, а не на клиенте: окно итогов и поражения показывает цифры после
 * перезагрузки вкладки и из чужой проекции, а позже эти же числа будет собирать сервер. Журнал
 * событий в состоянии не держим: `forkState` копирует всё, что правится, а поиск бота делает тысячи
 * форков на ход — растущий список записей стоил бы времени в каждом форке, а сводке нужны суммы и
 * порядок выбывания, а не история.
 *
 * Что где лежит:
 * - `player.stats` — суммы и максимумы (`import { statsOf }`): их пишут `SET_HEALTH` (урон, лечение,
 *   истощение, убийства вражеских бойцов, `maxHit`, `firstDamageRound`), `SET_COMBAT` (карты, бои, блок, отмены,
 *   `combatsAsAttacker`, `rangedDamageDealt`), `SET_CARDS` (сброс, дополнительный добор и максимум руки), перемещение
 *   (клетки, манёвры, телепорты) и `turnEnd` (`emptyHandTurns`);
 * - `player.cardStats` — вклад карт: суммарный урон и спасение от летального удара; из неё сводка
 *   (`results.js`) выбирает `bestCard`;
 * - `player.visitedTerrains` — уникальные земли, где стоял игрок; `terrainsCreated` — счётчик
 *   созданных клеток временной земли; `statusesApplied`/`statusesReceived` — счётчики статусов;
 * - `lost[].outSeq` — номер выбывания павшего бойца, `player.outSeq` — номер выбывания сдавшегося:
 *   по ним видно, кто ушёл последним (этим решается победа, когда живых не осталось);
 * - `state.outSeq` — общий счётчик выбываний (на него опирается `lastOutPlayerId`).
 */
export const STAT_KEYS = [
  'damageDealt',
  'damageTaken',
  'healed',
  'exhaustionDamage',
  'firstDamageRound',
  'emptyHandTurns',
  'combatsAsAttacker',
  'combatsLostAsAttacker',
  'rangedDamageDealt',
  'cardsPlayed',
  'cardsPlayedAttack',
  'cardsPlayedDefense',
  'cardsPlayedHybrid',
  'cardsPlayedEffect',
  'cardsDiscarded',
  'cardsDrawnExtra',
  'maxHand',
  'combatsWon',
  'combatsLost',
  'defensesWon',
  'defenseStreak',
  'maxDefenseStreak',
  'maxHit',
  'maxAttackDamage',
  'maxDamageTakenBattle',
  'maxBlocked',
  'effectsCancelled',
  'cardsCancelled',
  'cellsMoved',
  'teleports',
  'maneuvers',
  'kills',
  'heroKills',
];

const CARD_PLAYED_STATS = {
  attack: 'cardsPlayedAttack',
  defense: 'cardsPlayedDefense',
  hybrid: 'cardsPlayedHybrid',
  effect: 'cardsPlayedEffect',
};

/**
 * Счётчики игрока: недостающие поля считаются нулями. **Только чтение, без записи в игрока** —
 * функцию зовёт сводка (`results.js`), а её считает и клиентский `computed` на реактивном состоянии:
 * запись из чтения замыкала реактивность в бесконечный круг (`Maximum recursive updates exceeded`).
 * Создаёт счётчики первая запись — `addStat`.
 */
export const statsOf = player => {
  if (!player) return null;
  const current = player.stats ?? {};
  const stats = {};
  for (const key of STAT_KEYS) stats[key] = Number(current[key]) || 0;
  return stats;
};

export const addStat = (player, key, amount = 1) => {
  if (!player) return;
  const stats = statsOf(player);
  stats[key] = (Number(stats[key]) || 0) + amount;
  player.stats = stats;
};

export const maxStat = (player, key, value) => {
  if (!player) return;
  const stats = statsOf(player);
  stats[key] = Math.max(Number(stats[key]) || 0, Number(value) || 0);
  player.stats = stats;
};

/**
 * Убийство вражеского бойца без повторов: возврат после гибели не превращает одного героя в двух.
 * Ключ несёт владельца и id бойца — у разных игроков герой с тем же id не один и тот же.
 * Свои духи и союзники не считаются: «Жнец» и итоговая строка «Убито» — только про врагов.
 */
export const noteKill = (player, victimPlayerId, fighter, partyState = null) => {
  if (!player || !fighter) return;
  if (partyState) {
    const victim = findPlayer(partyState, victimPlayerId);
    if (!victim || !isEnemyPlayer(partyState, player.id, victim)) return;
  } else if (String(player.id) === String(victimPlayerId)) {
    return;
  }
  const id = fighter.id == null ? '' : String(fighter.id);
  if (!id) return;
  const key = `${String(victimPlayerId)}:${id}`;
  const killed = player.killedFighterKeys ?? [];
  if (killed.includes(key)) return;
  player.killedFighterKeys = [...killed, key];
  addStat(player, 'kills', 1);
  if (fighter.type === 'hero') addStat(player, 'heroKills', 1);
};

export const noteCardPlayed = (player, card) => {
  if (!player || !card) return;
  addStat(player, 'cardsPlayed', 1);
  const key = CARD_PLAYED_STATS[String(card.type ?? '')];
  if (key) addStat(player, key, 1);
};

const cardIdentity = card => {
  const id = card?.id ?? card?.instanceId ?? card?.title;
  return id == null || String(id) === '' ? null : String(id);
};

export const noteCardDamage = (player, card, amount = 0) => {
  const gained = Number(amount) || 0;
  const id = cardIdentity(card);
  if (!player || id == null || gained <= 0) return;
  const current = player.cardStats?.[id] ?? {};
  player.cardStats = {
    ...(player.cardStats ?? {}),
    [id]: {
      id,
      title: String(card.title ?? current.title ?? ''),
      type: String(card.type ?? current.type ?? ''),
      damage: (Number(current.damage) || 0) + gained,
      save: Number(current.save) || 0,
    },
  };
};

export const noteCardSave = (player, card, amount = 0) => {
  const saved = Number(amount) || 0;
  const id = cardIdentity(card);
  if (!player || id == null || saved <= 0) return;
  const current = player.cardStats?.[id] ?? {};
  player.cardStats = {
    ...(player.cardStats ?? {}),
    [id]: {
      id,
      title: String(card.title ?? current.title ?? ''),
      type: String(card.type ?? current.type ?? ''),
      damage: Number(current.damage) || 0,
      save: Math.max(Number(current.save) || 0, saved),
    },
  };
};

/** Следующий номер выбывания: кто ушёл последним, тот и победил, когда живых не осталось. */
export const nextOutSeq = partyState => {
  const next = (Number(partyState.outSeq) || 0) + 1;
  partyState.outSeq = next;
  return next;
};

/** Земли, на которых стоял игрок: список уникальных id, его показывает вкладка героя. */
export const noteVisitedTerrains = (player, terrainIds = []) => {
  if (!player || !Array.isArray(terrainIds)) return;
  const next = [...(player.visitedTerrains ?? [])];
  for (const terrain of terrainIds) {
    const id = String(terrain ?? '');
    if (id && !next.includes(id)) next.push(id);
  }
  if (next.length) player.visitedTerrains = next;
};

/** Наложенные и полученные статусы: счётчики по id, вкладка героя берёт из них число и названия. */
export const noteStatusApplied = (player, status) => {
  if (!player || status == null) return;
  const key = String(status);
  player.statusesApplied = {
    ...(player.statusesApplied ?? {}),
    [key]: (Number(player.statusesApplied?.[key]) || 0) + 1,
  };
};

export const noteStatusReceived = (player, status) => {
  if (!player || status == null) return;
  const key = String(status);
  player.statusesReceived = {
    ...(player.statusesReceived ?? {}),
    [key]: (Number(player.statusesReceived?.[key]) || 0) + 1,
  };
};

/** Созданные игроком клетки временной земли: счётчик по id земли. */
export const noteTerrainCreated = (player, terrain) => {
  if (!player || terrain == null) return;
  const key = String(terrain);
  player.terrainsCreated = {
    ...(player.terrainsCreated ?? {}),
    [key]: (Number(player.terrainsCreated?.[key]) || 0) + 1,
  };
};
