import { computed, markRaw, onBeforeUnmount, ref } from 'vue';
import { CanvasTexture, SRGBColorSpace } from 'three';
import { nodeAllTerrains, nodeTerrains } from '#shared/helpers/placement.js';
import { useTerrains } from '~/composables/api/terrains.js';
import {
  STROKE,
  patternSectors,
  screenTone,
  tokenRadius,
} from '~/composables/board/useBoardGeometry.js';
import { BOARD, BOARD_TONE, HIGHLIGHTS } from '~/constants/board.js';

export const useBoardScene = ({ board, phase }) => {
  const { colorOf, tileOf } = useTerrains();
  const radius = board.radius;
  const bounds = board.bounds;
  const center = computed(() => ({
    x: ((Number(bounds.value?.minX) || 0) + (Number(bounds.value?.maxX) || 0)) / 2,
    y: ((Number(bounds.value?.minY) || 0) + (Number(bounds.value?.maxY) || 0)) / 2,
  }));
  const thickness = computed(() => Math.max(4, radius.value * BOARD.cell.thickness));
  const topRadius = computed(() => Math.max(1, radius.value - STROKE.cell / 2));
  const highlightTone = computed(
    () => HIGHLIGHTS[String(phase?.value ?? '')]?.solid ?? HIGHLIGHTS.base,
  );
  const lineColor = computed(
    () => BOARD_TONE[screenTone.value]?.side ?? BOARD_TONE.dark.side,
  );

  const toWorld = (x, y) => [Number(x) - center.value.x, 0, Number(y) - center.value.y];

  const cells = computed(() =>
    board.nodes.value.map(node => {
      const terrains = nodeAllTerrains(node);
      const permanent = new Set(nodeTerrains(node));
      const patterns = patternSectors(terrains);
      const sectors = patterns.length
        ? patterns
        : [{ terrain: terrains[0] ?? null, whole: true, start: 0, end: Math.PI * 2 }];
      const sectorList = sectors.map(sector => ({
        terrain: sector.terrain,
        start: sector.start,
        end: sector.end,
        color: colorOf(sector.terrain) ?? STROKE.edgeLineColor,
        tile: tileOf(sector.terrain)?.url ?? null,
        temporary: sector.terrain != null && !permanent.has(sector.terrain),
      }));
      const world = toWorld(node.x, node.y);
      return {
        id: node.id,
        node,
        radius: radius.value,
        topRadius: topRadius.value,
        thickness: thickness.value,
        position: [world[0], -thickness.value / 2, world[2]],
        sideColor: board.isHighlightedCell(node) ? highlightTone.value : lineColor.value,
        hitRadius: radius.value * (1 + BOARD.cell.hitPad),
        data: { kind: 'cell', node },
        sectors: sectorList,
        dividers: sectorList.length > 1 ? sectorList.map(sector => sector.start) : [],
      };
    }),
  );

  const terrainUrls = computed(() => [
    ...new Set(
      cells.value.flatMap(cell => cell.sectors.map(sector => sector.tile)).filter(Boolean),
    ),
  ]);

  const edges = computed(() => {
    const byId = new Map(board.nodes.value.map(node => [String(node.id), node]));
    const seen = new Set();
    const list = [];
    const cellRadius = radius.value;
    const overlap = cellRadius * BOARD.cell.edgeOverlap;
    const trim = Math.max(0, cellRadius - overlap);
    for (const node of board.nodes.value) {
      for (const neighborId of node.neighbors || []) {
        const a = String(node.id);
        const b = String(neighborId);
        if (a === b) continue;
        const key = a < b ? `${a}-${b}` : `${b}-${a}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const other = byId.get(b);
        if (!other) continue;
        const from = toWorld(node.x, node.y);
        const to = toWorld(other.x, other.y);
        const dx = to[0] - from[0];
        const dz = to[2] - from[2];
        const length = Math.hypot(dx, dz) - trim * 2;
        if (length < 1) continue;
        list.push({
          key,
          position: [(from[0] + to[0]) / 2, -thickness.value / 2, (from[2] + to[2]) / 2],
          length,
          angle: Math.atan2(dz, dx),
          radius: Math.max(1, (cellRadius * BOARD.cell.edgeWidth) / 2),
        });
      }
    }
    return list;
  });

  const beams = computed(() => {
    const r = radius.value;
    const tone = highlightTone.value;
    return board.nodes.value
      .filter(node => board.isHighlightedCell(node))
      .map(node => {
        const world = toWorld(node.x, node.y);
        const active = board.isActiveCell(node);
        return {
          id: node.id,
          position: [world[0], 0, world[2]],
          tone,
          height: r * HIGHLIGHTS.beam.height,
          radius: r * HIGHLIGHTS.beam.radius,
          opacity: active ? HIGHLIGHTS.beam.opacity : HIGHLIGHTS.beam.opacity * 0.65,
          pulsing: board.isPulsingCell(node) || board.isDropCell(node),
        };
      });
  });

  const tokens = computed(() =>
    board.placedFighters.value.map(token => {
      const highlightColor = board.fighterHighlightColor(token);
      const world = toWorld(token.x, token.y);
      return {
        key: `${token.playerId}-${token.fighter.id}`,
        token,
        hp: String(Number(token.fighter.currentHp ?? 0)),
        color: highlightColor || token.heroColor || '#141414',
        position: [world[0], 0, world[2]],
        tokenRadius: tokenRadius(radius.value),
        data: { kind: 'fighter', token },
      };
    }),
  );

  const markers = computed(() =>
    (board.startMarkersOf?.value || []).map(marker => {
      const world = toWorld(marker.x, marker.y);
      const height = thickness.value * BOARD.marker.height;
      return {
        key: marker.id,
        text: marker.text,
        radius: marker.size,
        height,
        position: [world[0], height / 2, world[2]],
      };
    }),
  );

  // Вертикальный градиент столба: плотно у основания, прозрачно сверху.
  const beamTexture = ref(null);
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    if (context) {
      const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
      gradient.addColorStop(0, 'rgba(255, 255, 255, 0)');
      gradient.addColorStop(0.55, 'rgba(255, 255, 255, 0.22)');
      gradient.addColorStop(1, 'rgba(255, 255, 255, 0.95)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, canvas.width, canvas.height);
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      texture.needsUpdate = true;
      beamTexture.value = markRaw(texture);
    }
  }

  onBeforeUnmount(() => {
    beamTexture.value?.dispose?.();
  });

  return {
    cells,
    edges,
    beams,
    tokens,
    markers,
    beamTexture,
    terrainUrls,
    thickness,
    lineColor,
    colors: STROKE,
  };
};
