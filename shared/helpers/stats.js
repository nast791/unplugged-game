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
 * - `player.stats` — суммы (`import { statsOf }`), правится кирпичами: `SET_HEALTH` (урон, убийства),
 *   бой (`SET_COMBAT: resolve` — карты и исход битвы);
 * - `lost[].outSeq` — номер выбывания павшего бойца, `player.outSeq` — номер выбывания сдавшегося:
 *   по ним видно, кто ушёл последним (этим решается победа, когда живых не осталось);
 * - `state.outSeq` — общий счётчик выбываний (на него опирается `lastOutPlayerId`).
 */
export const STAT_KEYS = [
  'damageDealt',
  'damageTaken',
  'cardsPlayed',
  'combatsWon',
  'combatsLost',
  'kills',
  'heroKills',
];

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

/** Следующий номер выбывания: кто ушёл последним, тот и победил, когда живых не осталось. */
export const nextOutSeq = partyState => {
  const next = (Number(partyState.outSeq) || 0) + 1;
  partyState.outSeq = next;
  return next;
};
