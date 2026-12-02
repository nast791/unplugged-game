import { isPlayerAlive, zoneCards } from '#shared/helpers/base.js';
import { STAT_KEYS, statsOf } from '#shared/helpers/stats.js';

/**
 * Сводка партии для экранов: окно поражения и окно победы показывают одни и те же числа.
 *
 * Считается из состояния движка (`matchResults(partyState)`), поэтому её видят и сервер (`ui.results`
 * фазы `finished`), и клиент (в хотсите он держит состояние партии целиком). Никаких своих счётчиков
 * у интерфейса нет: всё, что можно сложить, сложено в `shared/helpers/stats.js`.
 */

const heroOf = player =>
  [...(player?.fighters ?? []), ...(player?.lost ?? [])].find(fighter => fighter.type === 'hero') ??
  null;

/** Павший герой с отметкой о выбывании: `outSeq`, `diedRound`, `diedBy`. */
const fallenHeroOf = player =>
  (player?.lost ?? []).find(fighter => fighter.type === 'hero') ?? null;

/**
 * Кто ушёл из партии последним: самый поздний номер выбывания среди павших бойцов и сдавшихся мест.
 * Этим решается победа, когда живых не осталось (`.docs/game-screen.md`, правило победы).
 */
export const lastOutPlayerId = partyState => {
  let best = null;
  for (const player of partyState?.players ?? []) {
    const fallen = [...(player.lost ?? [])];
    if (player.resigned) fallen.push({ outSeq: player.outSeq });
    for (const entry of fallen) {
      const seq = Number(entry?.outSeq);
      if (!Number.isFinite(seq)) continue;
      if (best == null || seq > best.seq) best = { seq, playerId: String(player.id) };
    }
  }
  return best?.playerId ?? null;
};

const seatOf = player => (Number.isInteger(Number(player?.order)) ? Number(player.order) : null);

/**
 * Места партии: **1 — победитель, дальше по выбыванию** (кто выбыл позже, тот выше). Порядок хода
 * (`player.order`) — это очередь за столом, а не итог, поэтому по нему места не ставятся: у победителя
 * он мог быть третьим, и «Ева победила, но она третья» — ошибка (замечание владельца). Пока партия
 * идёт (живых больше одного), мест нет вовсе: там показывается порядок хода.
 */
const placesOf = (players, { finished, winner }) => {
  if (!finished) return new Map();

  const winnerId = winner == null ? players.find(entry => entry.alive)?.playerId : String(winner);
  const rest = players
    .filter(entry => String(entry.playerId) !== String(winnerId))
    .sort((left, right) => (Number(right.outSeq) || 0) - (Number(left.outSeq) || 0));

  const places = new Map();
  if (winnerId != null) places.set(String(winnerId), 1);
  rest.forEach((entry, index) => places.set(String(entry.playerId), index + 2));
  return places;
};

const playerResults = (partyState, player) => {
  const hero = heroOf(player);
  const fallen = fallenHeroOf(player);
  const stats = statsOf(player) ?? {};
  const out = {};
  for (const key of STAT_KEYS) out[key] = Number(stats[key]) || 0;

  return {
    playerId: String(player.id),
    seat: seatOf(player),
    // место в итоге партии (1 — победитель): считается сводкой `matchResults`, здесь пусто
    place: null,
    control: String(player.control ?? 'human'),
    team: player.team ?? null,
    name: player.name ?? null,
    // героя опознаём и без бойца на поле: сдача уводит фигуры из `fighters`, и имени с артом взять
    // больше негде. Паспорт героя (`heroId`) остаётся на месте, а имя и портрет клиент достаёт из пака
    // (`useHeroArt`) — иначе вкладка сдавшегося места подписана прочерком.
    heroId: hero == null ? (player.heroId == null ? null : String(player.heroId)) : String(hero.id),
    heroName: hero == null ? null : String(hero.name ?? hero.id),
    portrait: hero?.image == null ? null : String(hero.image),
    hp: hero == null ? 0 : Number(hero.currentHp) || 0,
    maxHp: hero == null ? null : Number(hero.startHp) || null,
    alive: isPlayerAlive(partyState, player),
    resigned: player.resigned === true,
    resignReason: player.resignReason ?? null,
    stats: out,
    // порядок выбывания: 0 у тех, кто ещё в партии
    outSeq: fallen == null && !player.resigned ? 0 : Number(fallen?.outSeq ?? player.outSeq) || 0,
    diedRound: fallen?.diedRound == null ? null : Number(fallen.diedRound),
    diedBy: fallen?.diedBy == null ? null : String(fallen.diedBy),
    deckLeft: zoneCards(player.deck).length,
    handLeft: zoneCards(player.hand).length,
    discardCount: zoneCards(player.discard).length,
  };
};

/** Итог партии: winner (id) есть только у законченной партии. */
export const matchResults = partyState => {
  const players = (partyState?.players ?? []).map(player => playerResults(partyState, player));
  const alive = players.filter(entry => entry.alive);
  const finished = alive.length <= 1;
  const winner = partyState?.winner == null ? null : String(partyState.winner);
  // место в партии считает сводка, а не игрок: оно зависит от всех выбывших
  const places = placesOf(players, { finished, winner });
  for (const entry of players) entry.place = places.get(String(entry.playerId)) ?? null;

  return {
    finished,
    winner,
    round: Number(partyState?.round) || 1,
    turn: Number(partyState?.turn?.index) || 0,
    players,
    lastOut: lastOutPlayerId(partyState),
  };
};

export default matchResults;
