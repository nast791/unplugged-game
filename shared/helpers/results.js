import { isPlayerAlive, isTeamFormat, zoneCards } from '#shared/helpers/base.js';
import { badgeGroups } from '#shared/helpers/badges.js';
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

/** Внутри команды: живой выше выбывшего; равных разводит порядок хода (`seat`). */
const teamPlaceOrder = (left, right) => {
  if (left.alive !== right.alive) return left.alive ? -1 : 1;
  return (Number(left.seat) || 0) - (Number(right.seat) || 0);
};

/**
 * Места партии: **1 — победитель, дальше по выбыванию** (кто выбыл позже, тот выше). Порядок хода
 * (`player.order`) — это очередь за столом, а не итог, поэтому по нему места не ставятся: у победителя
 * он мог быть третьим, и «Ева победила, но она третья» — ошибка (замечание владельца). Пока партия
 * идёт (живых больше одного), мест нет вовсе: там показывается порядок хода.
 *
 * В командной игре место — у команды: оба игрока победившей команды получают 1-е, оба проигравшей —
 * 2-е. Внутри пары живой стоит выше выбывшего; если живы оба (или оба выбыли) — кто раньше ходил.
 */
const placesOf = (players, { finished, winner, teamFormat = false }) => {
  if (!finished) return new Map();

  const winnerId = winner == null ? players.find(entry => entry.alive)?.playerId : String(winner);
  const places = new Map();

  if (teamFormat) {
    const winnerTeam = players.find(entry => String(entry.playerId) === String(winnerId))?.team;
    if (winnerTeam != null) {
      const teams = [...new Set(players.map(entry => entry.team).filter(team => team != null))];
      const orderedTeams = [
        winnerTeam,
        ...teams.filter(team => String(team) !== String(winnerTeam)),
      ];
      orderedTeams.forEach((team, index) => {
        players
          .filter(entry => String(entry.team) === String(team))
          .sort(teamPlaceOrder)
          .forEach(entry => places.set(String(entry.playerId), index + 1));
      });
      for (const entry of players) {
        if (entry.team == null) places.set(String(entry.playerId), orderedTeams.length + 1);
      }
      return places;
    }
  }

  const rest = players
    .filter(entry => String(entry.playerId) !== String(winnerId))
    .sort((left, right) => (Number(right.outSeq) || 0) - (Number(left.outSeq) || 0));

  if (winnerId != null) places.set(String(winnerId), 1);
  rest.forEach((entry, index) => places.set(String(entry.playerId), index + 2));
  return places;
};

const bestCardOf = player => {
  let best = null;
  for (const entry of Object.values(player?.cardStats ?? {})) {
    const damage = Number(entry?.damage) || 0;
    const save = Number(entry?.save) || 0;
    if (damage <= 0 && save <= 0) continue;
    const value = Math.max(damage, save);
    if (best != null && value <= best.value) continue;
    best = {
      id: entry?.id == null ? null : String(entry.id),
      title: entry?.title == null ? null : String(entry.title),
      type: entry?.type == null ? null : String(entry.type),
      value,
      kind: save > damage ? 'save' : 'damage',
      damage,
      save,
    };
  }
  return best;
};

const playerResults = (partyState, player) => {
  const hero = heroOf(player);
  const fallen = fallenHeroOf(player);
  const stats = statsOf(player) ?? {};
  const out = {};
  for (const key of STAT_KEYS) out[key] = Number(stats[key]) || 0;
  const deckLeft = zoneCards(player.deck).length;
  const handLeft = zoneCards(player.hand).length;
  const discardCount = zoneCards(player.discard).length;
  const destroyedCount = zoneCards(player.destroyed).length;

  return {
    playerId: String(player.id),
    seat: seatOf(player),
    // место в итоге партии (1 — победитель): считается сводкой `matchResults`, здесь пусто
    place: null,
    control: String(player.control ?? 'human'),
    team: player.team ?? null,
    name: player.name ?? null,
    color: player.color ?? null,
    // героя опознаём и без бойца на поле: сдача уводит фигуры из `fighters`, и имени с артом взять
    // больше негде. Паспорт героя (`heroId`) остаётся на месте, а имя и портрет клиент достаёт из пака
    // (`useHeroArt`) — иначе вкладка сдавшегося места подписана прочерком.
    heroId: hero == null ? (player.heroId == null ? null : String(player.heroId)) : String(hero.id),
    heroName: hero == null ? null : String(hero.name ?? hero.id),
    gender: hero?.gender == null ? null : String(hero.gender),
    portrait: hero?.image == null ? null : String(hero.image),
    hp: hero == null ? 0 : Number(hero.currentHp) || 0,
    maxHp: hero == null ? null : Number(hero.startHp) || null,
    alive: isPlayerAlive(partyState, player),
    resigned: player.resigned === true,
    resignReason: player.resignReason ?? null,
    stats: out,
    bestCard: bestCardOf(player),
    // порядок выбывания: 0 у тех, кто ещё в партии
    outSeq: fallen == null && !player.resigned ? 0 : Number(fallen?.outSeq ?? player.outSeq) || 0,
    diedRound: fallen?.diedRound == null ? null : Number(fallen.diedRound),
    diedBy: fallen?.diedBy == null ? null : String(fallen.diedBy),
    // Снимок бойца, нанёсшего последний удар: имя, род и число для строки «добил/добила/добили».
    diedByFighter:
      fallen?.diedByFighter == null ? null : { ...fallen.diedByFighter },
    deckLeft,
    handLeft,
    discardCount,
    destroyedCount,
    cardsTotal: deckLeft + handLeft + discardCount + destroyedCount,
    terrainsCreated: { ...(player.terrainsCreated ?? {}) },
    visitedTerrains: [...(player.visitedTerrains ?? [])],
    statusesApplied: { ...(player.statusesApplied ?? {}) },
    statusesReceived: { ...(player.statusesReceived ?? {}) },
  };
};

/**
 * Настроение героя для окна итогов: в оконченной партии победитель — `victory`, остальные — `defeat`.
 * В идущей партии кликабельны только вкладки выбывших (живые отключены), поэтому любой выбранный
 * герой там — `defeat`.
 */
export const resultMoodOf = (results, hero) => {
  if (!hero) return null;
  if (!results?.finished) return 'defeat';
  const winnerId = results.winner == null ? null : String(results.winner);
  if (results.format === 'teams_2v2') {
    const winnerTeam = (results.players ?? []).find(
      entry => String(entry.playerId) === winnerId,
    )?.team;
    return winnerTeam != null &&
      hero.team != null &&
      String(hero.team) === String(winnerTeam)
      ? 'victory'
      : 'defeat';
  }
  return winnerId != null && String(hero.playerId) === winnerId ? 'victory' : 'defeat';
};

/** Итог партии: winner (id) есть только у законченной партии. */
export const matchResults = partyState => {
  const players = (partyState?.players ?? []).map(player => playerResults(partyState, player));
  const alive = players.filter(entry => entry.alive);
  const aliveSides = isTeamFormat(partyState)
    ? new Set(alive.filter(entry => entry.team != null).map(entry => String(entry.team))).size
    : alive.length;
  const finished = aliveSides <= 1;
  const winner = partyState?.winner == null ? null : String(partyState.winner);
  // место в партии считает сводка, а не игрок: оно зависит от всех выбывших
  const places = placesOf(players, {
    finished,
    winner,
    teamFormat: isTeamFormat(partyState),
  });
  for (const entry of players) entry.place = places.get(String(entry.playerId)) ?? null;
  if (finished) {
    // в командной игре два игрока делят место: живой выше выбывшего, равных разводит порядок хода
    players.sort((left, right) => {
      const placeDiff = (left.place ?? left.seat ?? 99) - (right.place ?? right.seat ?? 99);
      if (placeDiff !== 0) return placeDiff;
      if (left.alive !== right.alive) return left.alive ? -1 : 1;
      return (Number(left.seat) || 99) - (Number(right.seat) || 99);
    });
  }

  return {
    finished,
    winner,
    round: Number(partyState?.round) || 1,
    turn: Number(partyState?.turn?.index) || 0,
    mode: partyState?.settings?.mode ?? '',
    format: partyState?.settings?.format ?? '',
    cells: (partyState?.map?.nodes ?? []).length,
    players,
    lastOut: lastOutPlayerId(partyState),
    firstDamageBy: partyState?.firstDamageBy == null ? null : String(partyState.firstDamageBy),
  };
};

const BADGE_LIMIT = 2;
const ACHIEVEMENT_LIMIT = 3;

/** Достижения вкладки героя: от 0 до 3 на участника, в порядке приоритета. */
export const matchAchievements = results =>
  Object.fromEntries(
    [...badgeGroups(results)].map(([playerId, badges]) => [
      playerId,
      badges.slice(0, ACHIEVEMENT_LIMIT),
    ]),
  );

/** Плашки-достижения участников: до двух id на игрока в порядке приоритета. */
export const matchBadges = results =>
  Object.fromEntries(
    [...badgeGroups(results)].map(([playerId, badges]) => [
      playerId,
      badges.slice(0, BADGE_LIMIT).map(badge => badge.id),
    ]),
  );

export default matchResults;
