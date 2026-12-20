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
  return winnerId != null && String(hero.playerId) === winnerId ? 'victory' : 'defeat';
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
    mode: partyState?.settings?.mode ?? '',
    cells: (partyState?.map?.nodes ?? []).length,
    players,
    lastOut: lastOutPlayerId(partyState),
  };
};

const BADGE_LIMIT = 2;
const ACHIEVEMENT_LIMIT = 3;

const achievementCandidates = results => {
  const players = results?.players ?? [];
  const candidates = new Map(players.map(entry => [String(entry.playerId), []]));
  const statOf = (entry, key) => Number(entry?.stats?.[key]) || 0;

  const add = (playerId, badge) => {
    if (playerId == null) return;
    const list = candidates.get(String(playerId));
    if (!list || list.includes(badge)) return;
    list.push(badge);
  };

  const leadersBy = (badge, valueOf) => {
    const values = players.map(entry => Number(valueOf(entry)) || 0);
    const max = Math.max(0, ...values);
    if (max <= 0) return;
    players.forEach((entry, index) => {
      if (values[index] === max) add(entry.playerId, badge);
    });
  };

  const leaders = (key, badge) => leadersBy(badge, entry => statOf(entry, key));

  const fallen = players
    .filter(entry => Number(entry.outSeq) > 0 && entry.diedBy != null)
    .sort((left, right) => Number(left.outSeq) - Number(right.outSeq));
  if (fallen[0]) add(fallen[0].diedBy, 'firstBlood');

  if (results?.finished) {
    const winner = players.find(entry => String(entry.playerId) === String(results.winner));
    if (winner?.alive && Number(winner.hp) > 0 && Number(winner.hp) <= 2) {
      add(winner.playerId, 'lastBreath');
    }
  }

  const terrainCount = entry =>
    Object.values(entry?.terrainsCreated ?? {}).reduce(
      (total, value) => total + (Number(value) || 0),
      0,
    );
  const maxTerrain = Math.max(0, ...players.map(terrainCount));
  if (maxTerrain > 0) {
    players.forEach(entry => {
      if (terrainCount(entry) === maxTerrain) add(entry.playerId, 'terrainMaster');
    });
  }

  leadersBy(
    'defenseMaster',
    entry => Number(entry?.stats?.maxDefenseStreak) || statOf(entry, 'defensesWon'),
  );
  leaders('cardsPlayed', 'cardMaster');
  leaders('maxHit', 'berserker');
  leaders('damageDealt', 'heavyHitter');
  leaders('combatsWon', 'duelist');
  leaders('kills', 'hunter');
  leaders('damageTaken', 'stubborn');

  return candidates;
};

const mostFrequentTerrain = terrains => {
  let best = null;
  for (const [terrain, rawCount] of Object.entries(terrains ?? {})) {
    const count = Number(rawCount) || 0;
    if (count <= 0) continue;
    if (best == null || count > best.count) best = { terrain, count };
  }
  return best;
};

const achievementContext = (entry, id) => {
  if (id === 'terrainMaster') {
    const created = entry?.terrainsCreated ?? {};
    const count = Object.values(created).reduce((total, value) => total + (Number(value) || 0), 0);
    return { count, terrain: mostFrequentTerrain(created)?.terrain ?? null };
  }
  if (id === 'lastBreath') return { hp: Number(entry?.hp) || 0 };
  if (id === 'defenseMaster') {
    return {
      count: Number(entry?.stats?.maxDefenseStreak) || Number(entry?.stats?.defensesWon) || 0,
    };
  }
  const statKey = {
    cardMaster: 'cardsPlayed',
    berserker: 'maxHit',
    heavyHitter: 'damageDealt',
    duelist: 'combatsWon',
    hunter: 'kills',
    stubborn: 'damageTaken',
  }[id];
  return statKey ? { count: Number(entry?.stats?.[statKey]) || 0 } : {};
};

/** Достижения вкладки героя: от 0 до 3 на участника, с данными для расшифровки. */
export const matchAchievements = results => {
  const players = results?.players ?? [];
  const candidates = achievementCandidates(results);
  return Object.fromEntries(
    players.map(entry => {
      const id = String(entry.playerId);
      return [
        id,
        (candidates.get(id) ?? [])
          .slice(0, ACHIEVEMENT_LIMIT)
          .map(achievementId => ({ id: achievementId, ...achievementContext(entry, achievementId) })),
      ];
    }),
  );
};

/** Плашки-достижения участников: 1–2 на игрока по цифрам сводки; id разбирает словарь `HINTS.results`. */
export const matchBadges = results => {
  const players = results?.players ?? [];
  const candidates = achievementCandidates(results);
  const badges = new Map(
    players.map(entry => [
      String(entry.playerId),
      (candidates.get(String(entry.playerId)) ?? []).slice(0, BADGE_LIMIT),
    ]),
  );

  for (const entry of players) {
    const list = badges.get(String(entry.playerId));
    if (!list.length) list.push('veteran');
  }

  return Object.fromEntries(badges);
};

export default matchResults;
