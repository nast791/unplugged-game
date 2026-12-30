import { computed, isRef } from 'vue';
import { fighterStatuses } from '#shared/constants/statuses.js';
import { useStatuses } from '~/composables/api/statuses.js';
import {
  fieldBounds,
  nodeRadius,
  placementMarkers,
  placementOngoing,
  tokenFaceRadius,
  tokenRadius,
} from '~/composables/board/useBoardGeometry.js';
import { BOARD } from '~/constants/board.js';

const read = value => (isRef(value) ? value.value : value);

export const useBoardMap = source => {
  const { statusOf: statusInfo } = useStatuses();

  const nodes = computed(() => {
    const map = read(source.map);
    return Array.isArray(map?.nodes) ? map.nodes : [];
  });
  const nodeSize = computed(() => Number(read(source.map)?.settings?.nodeSize) || 72);
  const radius = computed(() => nodeRadius(nodeSize.value));

  const nodeById = computed(() => {
    const map = new Map();
    for (const node of nodes.value) map.set(String(node.id), node);
    return map;
  });

  const bounds = computed(() =>
    fieldBounds(nodes.value, radius.value, {
      showMarkers: placementOngoing(read(source.players)),
    }),
  );

  const startMarkersOf = computed(() =>
    placementMarkers(nodes.value, radius.value, read(source.players)),
  );

  const placedFighters = computed(() => {
    const viewer = String(read(source.viewerId) ?? '');
    const list = [];
    for (const player of read(source.players) || []) {
      const inPlacement = String(read(source.phase) ?? '') === 'gameStart';
      if (inPlacement && String(player.id) !== viewer) continue;

      for (const fighter of player.fighters || []) {
        if (fighter.currentPosition == null) continue;
        const node = nodeById.value.get(String(fighter.currentPosition));
        if (!node) continue;
        list.push({
          playerId: String(player.id),
          heroColor: player.color || '#141414',
          fighter,
          x: node.x,
          y: node.y,
        });
      }
    }

    const groups = new Map();
    for (const token of list) {
      const key = String(token.fighter.currentPosition);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(token);
    }

    const moving = new Set((read(source.movingFighterIds) || []).map(id => String(id)));
    const hover = Math.max(6, radius.value * 0.45);
    const selectedId = String(read(source.selectedFighterId) ?? '');

    const placed = [];
    for (const group of groups.values()) {
      if (group.length === 1) {
        placed.push(group[0]);
        continue;
      }

      const moverIndex = group.findIndex(token => moving.has(String(token.fighter.id)));
      if (moverIndex < 0) {
        group.forEach((token, index) => {
          const shift = (index - (group.length - 1) / 2) * 16;
          placed.push({ ...token, x: token.x + shift, y: token.y - shift });
        });
        continue;
      }

      const resting = group.filter((_, index) => index !== moverIndex);
      const mover = group[moverIndex];
      const activeMover = selectedId !== '' && selectedId === String(mover.fighter.id);
      for (const token of resting) placed.push(token);
      placed.push(
        activeMover ? mover : { ...mover, x: mover.x + hover * 0.25, y: mover.y - hover },
      );
    }
    return placed;
  });

  const statusBoxOf = index => {
    const body = tokenRadius(radius.value);
    const size = Math.max(12, body * 0.5);
    const outer = size / 2 + Math.max(1.5, size * BOARD.token.statusBezel);
    const ring = tokenFaceRadius(radius.value) + outer + Math.max(1, body * 0.02);
    const step = (size * 1.25) / ring;
    const angle = -Math.PI * 0.16 - index * step;
    return { x: Math.cos(angle) * ring, y: Math.sin(angle) * ring, size, outer };
  };

  const fighterStatusBadges = token =>
    fighterStatuses(token?.fighter).map((status, index) => {
      const { x, y, size, outer } = statusBoxOf(index);
      const info = statusInfo(status.id);
      return {
        id: status.id,
        title: info?.title ?? status.id,
        text: [info?.text, status.untilText].filter(Boolean).join(' '),
        anchor: {
          x: Number(token?.x ?? 0) + x,
          y: Number(token?.y ?? 0) + y,
          size,
          outer,
        },
      };
    });

  return {
    nodes,
    radius,
    bounds,
    startMarkersOf,
    placedFighters,
    fighterStatusBadges,
  };
};
