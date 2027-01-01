import { computed, getCurrentScope, onScopeDispose, ref, watch } from 'vue';
import { useStatuses } from '~/composables/api/statuses.js';
import { tokenRadius } from '~/composables/board/useBoardGeometry.js';
import { useSettings } from '~/composables/settings/useSettings.js';
import { BOARD } from '~/constants/board.js';

/**
 * Статусы, наложенные на проходе перемещением, всплывают на фишке, когда идущий до неё дошёл.
 * `paths` — клетки шагов (начало, затем клетки после каждого шага); статус на клетке `paths[i]`
 * показываем через `i` отрезков анимации.
 */
export const statusRevealPlan = ({
  statusAdds = [],
  paths = {},
  cellOf,
  tokenMove = 0,
  slack = 0,
}) => {
  const delays = new Map();
  for (const add of statusAdds ?? []) {
    const cell = String(cellOf?.(add) ?? '');
    if (!cell) continue;
    let at = Infinity;
    for (const path of Object.values(paths ?? {})) {
      if (!Array.isArray(path)) continue;
      const index = path.findIndex((cellId, position) => position > 0 && String(cellId) === cell);
      if (index > 0) at = Math.min(at, index);
    }
    if (!Number.isFinite(at)) continue;
    for (const statusId of add.statuses ?? []) {
      const key = `${String(add.playerId)}-${String(add.fighterId)}-${String(statusId)}`;
      const delay = Math.max(0, at * tokenMove + slack);
      delays.set(key, Math.min(delays.get(key) ?? Infinity, delay));
    }
  }
  return [...delays.entries()].map(([key, delay]) => ({ key, delay }));
};

export const useBoardStatuses = ({ board, tokens, detailsHidden = null }) => {
  const { statusOf } = useStatuses();
  const { duration } = useSettings();
  const hiddenStatusKeys = ref(new Set());
  const revealTimers = new Set();
  const hiddenByToken = computed(() => {
    const value = detailsHidden?.value;
    return value instanceof Set ? value : null;
  });

  const clearStatusReveal = () => {
    for (const timer of revealTimers) clearTimeout(timer);
    revealTimers.clear();
    hiddenStatusKeys.value = new Set();
  };

  const scheduleStatusReveal = () => {
    const replay = board.movementReplay?.value ?? null;
    if (!replay) return;
    if (String(replay.playerId ?? '') === String(board.viewerId?.value ?? '')) return;
    clearStatusReveal();
    const adds = Array.isArray(replay.statusAdds) ? replay.statusAdds : [];
    if (!adds.length) return;

    const pieces = new Map(
      (tokens.value ?? []).map(piece => [
        `${String(piece.token?.playerId)}-${String(piece.token?.fighter?.id)}`,
        piece,
      ]),
    );
    const plan = statusRevealPlan({
      statusAdds: adds,
      paths: replay.paths,
      tokenMove: duration('tokenMove'),
      slack: 32,
      cellOf: add => {
        const piece = pieces.get(`${String(add.playerId)}-${String(add.fighterId)}`);
        return piece?.token?.fighter?.currentPosition;
      },
    });
    if (!plan.length) return;

    const hidden = new Set(hiddenStatusKeys.value);
    for (const { key, delay } of plan) {
      hidden.add(key);
      const timer = setTimeout(() => {
        revealTimers.delete(timer);
        const next = new Set(hiddenStatusKeys.value);
        next.delete(key);
        hiddenStatusKeys.value = next;
      }, delay);
      revealTimers.add(timer);
    }
    hiddenStatusKeys.value = hidden;
  };

  const scheduleStepStatusReveal = () => {
    const event = board.stepStatusReveal?.value ?? null;
    const adds = Array.isArray(event?.adds) ? event.adds : [];
    if (!adds.length) return;
    const delay = duration('tokenMove') + 32;
    const hidden = new Set(hiddenStatusKeys.value);
    for (const add of adds) {
      for (const statusId of add.statuses ?? []) {
        const key = `${String(add.playerId)}-${String(add.fighterId)}-${String(statusId)}`;
        hidden.add(key);
        const timer = setTimeout(() => {
          revealTimers.delete(timer);
          const next = new Set(hiddenStatusKeys.value);
          next.delete(key);
          hiddenStatusKeys.value = next;
        }, delay);
        revealTimers.add(timer);
      }
    }
    hiddenStatusKeys.value = hidden;
  };

  watch(() => board.movementReplay?.value?.id ?? null, scheduleStatusReveal, {
    immediate: true,
    flush: 'sync',
  });
  watch(() => board.stepStatusReveal?.value?.id ?? null, scheduleStepStatusReveal, {
    immediate: true,
    flush: 'sync',
  });
  if (getCurrentScope()) onScopeDispose(clearStatusReveal);

  const statusItems = computed(() => {
    const height = tokenRadius(board.radius.value) * BOARD.token.height;
    return tokens.value.flatMap(piece => {
      if (piece.selected || piece.selectable || piece.picked) return [];
      return board
        .fighterStatusBadges(piece.token)
        .map(badge => {
          const art = statusOf(badge.id)?.art;
          if (!art) return null;
          return {
            key: `${piece.key}-${badge.id}`,
            pieceKey: piece.key,
            badge,
            art,
            position: [
              piece.position[0] + (badge.anchor.x - piece.token.x),
              height / 2,
              piece.position[2] + (badge.anchor.y - piece.token.y),
            ],
            radius: badge.anchor.outer,
            height,
          };
        })
        .filter(Boolean);
    });
  });

  const visibleStatusItems = computed(() =>
    statusItems.value.filter(
      item =>
        !hiddenStatusKeys.value.has(item.key) && !hiddenByToken.value?.has(item.pieceKey),
    ),
  );

  return { statusItems, visibleStatusItems };
};
