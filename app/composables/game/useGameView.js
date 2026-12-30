import { useState } from 'nuxt/app';
import { fighterStatuses } from '#shared/constants/statuses.js';
import { runAction, runLifecycle } from '#shared/publicApi.js';
import { clearClock, markClock, restoreClock } from '~/composables/game/useClock.js';

const zoneCards = zone => (Array.isArray(zone?.cards) ? zone.cards.map(card => ({ ...card })) : []);

const zoneCount = zone => zone?.count ?? (Array.isArray(zone?.cards) ? zone.cards.length : 0);

export const adaptPartyView = raw => {
  if (!raw) return null;

  const turnObj = raw.turn && typeof raw.turn === 'object' ? raw.turn : null;

  return {
    ...raw,
    phase: raw.hook ?? raw.phase ?? null,
    currentPlayer: turnObj?.playerId ?? raw.currentPlayer ?? null,
    turn: turnObj?.index ?? (typeof raw.turn === 'number' ? raw.turn : 0),
    // счётчик карточки — числа движка: остаток из состояния уже учитывает идущее действие
    // (списывается его концом, `shared/helpers/turn.js`), компенсировать нечего
    actionsLeft: turnObj?.actionsLeft ?? raw.actionsLeft ?? 0,
    // счётчик карточки — числа движка: «осталось/всего» хода плюс выданный в этом ходу запас
    actionsTotal: Number(turnObj?.actionsTotal ?? raw.actionsTotal) || 0,
    actionsBonus: Number(turnObj?.bonus?.actions) || 0,
    winner: raw.winner ?? null,

    players: (raw.players ?? []).map(({ deck, discard, destroyed, hand, ...p }) => ({
      ...p,
      hand: zoneCards(hand),
      handCount: zoneCount(hand),
      discard: zoneCards(discard),
      destroyed: zoneCards(destroyed),
      deck: zoneCards(deck),
      deckVisible: Array.isArray(deck?.cards) && deck.cards.length > 0,
      deckCount: zoneCount(deck),
      discardCount: zoneCount(discard),
      destroyedCount: zoneCount(destroyed),
    })),
  };
};

// Клетки пути одного шага: из маршрута, а без него — «откуда → куда».
const stepCells = move => {
  const from = String(move.from);
  const to = move.to == null ? null : String(move.to);
  if (Array.isArray(move.route) && move.route.length) {
    const route = move.route.map(String);
    const cells = route[0] === from ? route : [from, ...route];
    if (to != null && cells[cells.length - 1] !== to) cells.push(to);
    return cells;
  }
  return to == null ? [from] : [from, to];
};

/**
 * Запись для прыжка чужих: перемещение закрылось этим действием — у каждого тронутого бойца
 * запоминаем клетку старта (`origins`) и финальный путь. Обычное перемещение — один прыжок до
 * итоговой клетки, шаговое (`stepwise`) — по шагам. Открытое и пустое — без анимации.
 */
export const movementReplayOf = (movement, after, id) => {
  if (!movement || after) return null;
  const origins = {};
  const paths = {};
  const stepwise = movement.stepwise === true;
  for (const move of movement.moves ?? []) {
    const fighterId = String(move.fighterId);
    if (!(fighterId in origins)) {
      const origin = movement.origins?.[fighterId] ?? move.from;
      if (origin == null) continue;
      origins[fighterId] = String(origin);
      paths[fighterId] = [String(origin)];
    }
    if (stepwise) {
      for (const cell of stepCells(move)) {
        const path = paths[fighterId];
        if (cell !== path[path.length - 1]) path.push(cell);
      }
      continue;
    }
    // обычное перемещение чужим показываем одним прыжком: промежуточные шаги — его выбор, не финал
    const to = move.to == null ? null : String(move.to);
    if (to != null) paths[fighterId] = [origins[fighterId], to];
  }
  if (!Object.keys(origins).length) return null;
  return {
    id: String(id),
    playerId: movement.playerId == null ? null : String(movement.playerId),
    origins,
    paths,
  };
};

const fighterKey = (playerId, fighterId) => `${String(playerId)}|${String(fighterId)}`;

export const movementStatusSnapshotOf = state => {
  const snapshot = {};
  for (const player of state?.players ?? []) {
    for (const fighter of player.fighters ?? []) {
      const key = fighterKey(player.id, fighter.id);
      const statuses = fighterStatuses(fighter).map(status => status.id);
      if (statuses.length) snapshot[key] = statuses;
    }
  }
  return snapshot;
};

export const movementStatusAddsOf = (snapshot, state, statusId) => {
  if (!snapshot || !statusId) return [];
  const adds = [];
  for (const player of state?.players ?? []) {
    for (const fighter of player.fighters ?? []) {
      if (!fighterStatuses(fighter).some(status => status.id === statusId)) continue;
      const key = fighterKey(player.id, fighter.id);
      if ((snapshot[key] ?? []).includes(statusId)) continue;
      adds.push({
        playerId: String(player.id),
        fighterId: String(fighter.id),
        statuses: [statusId],
      });
    }
  }
  return adds;
};

/**
 * Чужое перемещение не показываем по промежуточным шагам: доска получает финальный прыжок только
 * после закрытия черновика. Само открытие (без шагов) не скрываем — путь ещё не менялся.
 */
export const hidesOpponentMovementDraft = ({ before, after, viewerId }) => {
  if (!after || after.playerId == null) return false;
  if (!viewerId) return false;
  if (String(after.playerId) === String(viewerId)) return false;
  return before != null || (after.moves?.length ?? 0) > 0;
};

const actionErrorMessage = err => {
  const data = err && typeof err === 'object' ? err.data : null;
  const candidates = [
    data?.data?.message,
    data?.message,
    data?.statusMessage,
    err instanceof Error ? err.message : null,
  ];
  for (const raw of candidates) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    if (raw === 'Bad Request' || raw === 'Action failed') continue;
    if (raw.startsWith('[POST]') || raw.startsWith('[GET]')) continue;
    return raw;
  }
  return 'Ошибка хода';
};

const STORAGE_KEY = 'unplugged:party:host';

const storage = () => (typeof sessionStorage === 'undefined' ? null : sessionStorage);

const storedHost = () => {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const persistHost = state => {
  const store = storage();
  if (!store) return;
  try {
    if (state) store.setItem(STORAGE_KEY, JSON.stringify(state));
    else store.removeItem(STORAGE_KEY);
  } catch {}
};

const syncClocks = raw => {
  restoreClock('party:placement', raw?.clock?.placementStartedAt);
  restoreClock('party:play', raw?.clock?.playStartedAt);
};

export const useGameView = () => {
  const hostState = useState('party:host', () => null);
  const view = useState('party:view', () => null);
  const gameId = useState('party:gameId', () => null);
  const playerId = useState('party:playerId', () => null);
  const steps = useState('party:steps', () => 0);
  const selectedFighterId = useState('party:selectedFighter', () => null);
  const movementReplay = useState('party:movementReplay', () => null);
  const movementReplaySeq = useState('party:movementReplaySeq', () => 0);
  const movementStatusBefore = useState('party:movementStatusBefore', () => null);
  const stepStatusReveal = useState('party:stepStatusReveal', () => null);
  const stepStatusRevealSeq = useState('party:stepStatusRevealSeq', () => 0);

  const seed = (state, asPlayerId) => {
    hostState.value = runLifecycle(structuredClone(state));
    gameId.value = String(state.id);
    playerId.value = String(asPlayerId);
    steps.value = 0;
    movementReplay.value = null;
    movementStatusBefore.value = null;
    stepStatusReveal.value = null;
    markClock('party:placement');
    clearClock('party:play');
    persistHost(hostState.value);
  };

  const seedView = raw => {
    view.value = adaptPartyView(raw);
    syncClocks(raw);
    return view.value;
  };

  const bootstrap = async (id, asPlayerId) => {
    const gid = String(id);
    const pid = String(asPlayerId);
    gameId.value = gid;
    playerId.value = pid;

    if (!hostState.value || String(hostState.value.id) !== gid) {
      const saved = storedHost();
      if (saved && String(saved.id) === gid) hostState.value = saved;
    }
    if (!hostState.value || String(hostState.value.id) !== gid) {
      throw new Error('Партия не найдена в этой вкладке — начните новую из лобби');
    }

    hostState.value = runLifecycle(hostState.value);
    if (!hostState.value?.movement) movementStatusBefore.value = null;
    else if (movementStatusBefore.value == null) {
      movementStatusBefore.value = movementStatusSnapshotOf(hostState.value);
    }
    persistHost(hostState.value);

    if (view.value?.id === gid) {
      syncClocks(view.value);
      return view.value;
    }

    const raw = await $fetch('/api/party/view', {
      query: { gameId: gid, playerId: pid },
    });
    view.value = adaptPartyView(raw);
    syncClocks(raw);
    return view.value;
  };

  const discard = () => {
    persistHost(null);
    clearClock('party:placement');
    clearClock('party:play');
    clear();
  };

  let requestChain = Promise.resolve();

  const postState = body => {
    const request = requestChain.then(() =>
      $fetch('/api/party/state', {
        method: 'POST',
        body,
      }),
    );
    requestChain = request.then(
      () => undefined,
      () => undefined,
    );
    return request;
  };

  const refreshMovementReplay = (movement, after, statusAdds = []) => {
    const nextId = movementReplaySeq.value + 1;
    const replay = movementReplayOf(movement, after, nextId);
    if (replay) {
      replay.statusAdds = statusAdds;
      movementReplaySeq.value = nextId;
    }
    movementReplay.value = replay;
  };

  const sendAction = async action => {
    if (!hostState.value?.id) {
      throw new Error('Нет state партии');
    }
    const payload = {
      ...action,
      playerId: String(action.playerId ?? playerId.value),
    };
    try {
      const beforeState = hostState.value;
      const movement = beforeState?.movement ?? null;
      hostState.value = runAction(beforeState, payload);
      const afterMovement = hostState.value?.movement ?? null;
      if (movement == null && afterMovement != null) {
        movementStatusBefore.value = movementStatusSnapshotOf(beforeState);
      }
      const hideDraft = hidesOpponentMovementDraft({
        before: movement,
        after: afterMovement,
        viewerId: playerId.value,
      });
      steps.value += 1;
      persistHost(hostState.value);
      const raw = await postState({
        gameId: hostState.value.id,
        state: hostState.value,
        playerId: playerId.value,
        action: payload,
      });
      if (!hideDraft) view.value = adaptPartyView(raw);
      syncClocks(raw);
      const closedMovement = movement != null && afterMovement == null;
      const statusAdds = closedMovement
        ? movementStatusAddsOf(
            movementStatusBefore.value,
            hostState.value,
            movement.statusOnPass?.status,
          )
        : [];
      // Свой шаг: токен идёт один отрезок, статус на прошедшем бойце всплывает к приземлению.
      const passStatus = movement?.statusOnPass?.status ?? null;
      if (
        movement != null &&
        passStatus &&
        String(movement.playerId ?? '') === String(playerId.value ?? '')
      ) {
        const stepAdds = movementStatusAddsOf(
          movementStatusSnapshotOf(beforeState),
          hostState.value,
          passStatus,
        );
        if (stepAdds.length) {
          stepStatusRevealSeq.value += 1;
          stepStatusReveal.value = { id: stepStatusRevealSeq.value, adds: stepAdds };
        }
      }
      refreshMovementReplay(movement, afterMovement, statusAdds);
      if (closedMovement) movementStatusBefore.value = null;
      return view.value;
    } catch (err) {
      throw new Error(actionErrorMessage(err));
    }
  };

  const refresh = async () => {
    if (!gameId.value) {
      throw new Error('Нет gameId');
    }
    const raw = await $fetch('/api/party/view', {
      query: { gameId: gameId.value, playerId: playerId.value },
    });
    view.value = adaptPartyView(raw);
    syncClocks(raw);
    return view.value;
  };

  const clear = () => {
    hostState.value = null;
    view.value = null;
    gameId.value = null;
    playerId.value = null;
    selectedFighterId.value = null;
    movementReplay.value = null;
    movementStatusBefore.value = null;
    stepStatusReveal.value = null;
  };

  return {
    hostState,
    view,
    gameId,
    playerId,
    steps,
    selectedFighterId,
    movementReplay,
    stepStatusReveal,
    seed,
    seedView,
    bootstrap,
    sendAction,
    refresh,
    discard,
    clear,
  };
};
