import { computed, reactive, ref, watchEffect } from 'vue';
import { Vector2 } from 'three';
import { seatSide } from '#shared/constants/seats.js';
import { BOARD, BOARD_TONE } from '~/constants/board.js';

// Тон выбранного фона для цветов доски: экран ставит, доска читает.
export const screenTone = ref('dark');

export const nodeRadius = nodeSize => {
  const size = Number(nodeSize) || 72;
  return Math.max(
    BOARD.cell.radius.min,
    Math.min(BOARD.cell.radius.max, size / 2),
  );
};

const tonePalette = computed(() => BOARD_TONE[screenTone.value] ?? BOARD_TONE.dark);

export const STROKE = reactive({
  cell: BOARD.cell.stroke.cell,
  highlight: BOARD.cell.stroke.highlight,
  edgeLineColor: tonePalette.value.link,
});

watchEffect(() => {
  STROKE.edgeLineColor = tonePalette.value.link;
});

export const tokenRadius = cellRadius =>
  Math.max(8, cellRadius * BOARD.token.baseRadius);
export const tokenFaceRadius = cellRadius => tokenRadius(cellRadius) * BOARD.token.face;

const sectorAngles = terrains => {
  const list = Array.isArray(terrains) ? terrains.filter(Boolean) : [];
  if (list.length < 2) return [];
  const angle = 360 / list.length;
  return list.map((terrain, index) => ({
    terrain,
    rotation: -90 + angle * index,
    angle,
  }));
};

/** UV по вертикали плоской выдавленной фигуры: градиент идёт сверху вниз, а не по мировым координатам. */
export const flatShapeUv = (minY, maxY) => {
  const range = Math.max(1e-6, maxY - minY);
  const uvAt = (vertices, index) => {
    const y = vertices[index * 3 + 1];
    return new Vector2(0, Math.min(1, Math.max(0, (y - minY) / range)));
  };

  return {
    generateTopUV: (_geometry, vertices, a, b, c) => [
      uvAt(vertices, a),
      uvAt(vertices, b),
      uvAt(vertices, c),
    ],
    generateSideWallUV: (_geometry, vertices, a, b, c, d) => [
      uvAt(vertices, a),
      uvAt(vertices, b),
      uvAt(vertices, c),
      uvAt(vertices, d),
    ],
  };
};

export const patternSectors = terrains => {
  const list = (Array.isArray(terrains) ? terrains : []).filter(Boolean);
  if (!list.length) return [];
  const sectors = sectorAngles(list);
  if (!sectors.length) return [{ terrain: list[0], whole: true, start: 0, end: Math.PI * 2 }];
  return sectors.map(sector => ({
    terrain: sector.terrain,
    whole: false,
    start: (sector.rotation * Math.PI) / 180,
    end: ((sector.rotation + sector.angle) * Math.PI) / 180,
  }));
};

const markerPlacement = (node, centre) => {
  if (!node || !centre) return 'right';
  const dx = node.x - centre.x;
  const dy = node.y - centre.y;
  if (Math.abs(dx) >= Math.abs(dy) * 1.15) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'bottom' : 'top';
};

const markerSide = (node, centre) => seatSide(node?.position) ?? markerPlacement(node, centre);

const startMarkers = (nodes, radius, { show = false } = {}) => {
  if (!show) return [];
  const list = (Array.isArray(nodes) ? nodes : []).filter(
    node => node && Number.isFinite(node.x) && Number.isFinite(node.y),
  );
  if (!list.length) return [];
  const xs = list.map(node => node.x);
  const ys = list.map(node => node.y);
  const centre = {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
  return list
    .map(node => {
      const order = Number(node?.position);
      if (node?.heroStart !== true || !Number.isFinite(order) || order <= 0) return null;
      const placement = markerSide(node, centre);
      const size = Math.max(
        BOARD.marker.minSize,
        Math.round(radius * BOARD.marker.sizeFactor),
      );
      const offset = {
        right: { x: radius, y: 0 },
        left: { x: -radius, y: 0 },
        top: { x: 0, y: -radius },
        bottom: { x: 0, y: radius },
      }[placement] ?? { x: radius, y: 0 };
      return {
        id: String(node.id),
        x: (Number(node.x) || 0) + offset.x,
        y: (Number(node.y) || 0) + offset.y,
        size,
        text: String(order),
      };
    })
    .filter(Boolean);
};

export const placementOngoing = players =>
  (Array.isArray(players) ? players : []).some(player => player?.placementReady !== true);

export const placementMarkers = (nodes, radius, players) =>
  startMarkers(nodes, radius, { show: placementOngoing(players) });

export const fieldBounds = (nodes, radius, { showMarkers = true } = {}) => {
  const list = (Array.isArray(nodes) ? nodes : []).filter(
    node => node && Number.isFinite(node.x) && Number.isFinite(node.y),
  );
  if (!list.length) return { minX: 0, minY: 0, maxX: 400, maxY: 300 };

  const pad = radius + STROKE.highlight / 2;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of list) {
    minX = Math.min(minX, node.x - pad);
    minY = Math.min(minY, node.y - pad);
    maxX = Math.max(maxX, node.x + pad);
    maxY = Math.max(maxY, node.y + pad);
  }

  if (showMarkers) {
    for (const marker of startMarkers(list, radius, { show: true })) {
      const half = marker.size + 2;
      minX = Math.min(minX, marker.x - half);
      minY = Math.min(minY, marker.y - half);
      maxX = Math.max(maxX, marker.x + half);
      maxY = Math.max(maxY, marker.y + half);
    }
  }
  return { minX, minY, maxX, maxY };
};
