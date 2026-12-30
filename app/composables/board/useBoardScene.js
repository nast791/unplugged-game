import { computed, markRaw, onBeforeUnmount, ref } from 'vue';
import { CanvasTexture, SRGBColorSpace } from 'three';
import { BATTLE_ROLE_GRADIENTS } from '#shared/constants/tuning.js';
import { nodeAllTerrains, nodeTerrains } from '#shared/helpers/placement.js';
import { useTerrains } from '~/composables/api/terrains.js';
import {
  STROKE,
  patternSectors,
  screenTone,
  tokenRadius,
} from '~/composables/board/useBoardGeometry.js';
import { BOARD, BOARD_TONE, HIGHLIGHTS } from '~/constants/board.js';

const angleKey = angle => {
  const turn = Math.PI * 2;
  const normalized = ((angle % turn) + turn) % turn;
  return Math.round(normalized * 1e6);
};

const verticalGradientTexture = stops => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
  stops.forEach((color, index) => {
    gradient.addColorStop(index / Math.max(1, stops.length - 1), color);
  });
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return markRaw(texture);
};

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
      const highlighted = board.isHighlightedCell(node);
      const rim = highlighted ? Math.max(1, radius.value * HIGHLIGHTS.rim.width) : 0;

      // Пунктир временной земли: только радиальные штрихи вместо сплошных разделителей.
      // Жёлтой заливки и обводки нет.
      const temporary = BOARD.cell.temporary;
      const temporaryEdges = new Set(
        sectorList
          .filter(sector => sector.temporary)
          .flatMap(sector => [angleKey(sector.start), angleKey(sector.end)]),
      );
      const dividers =
        sectorList.length > 1
          ? sectorList
              .map(sector => sector.start)
              .filter(angle => !temporaryEdges.has(angleKey(angle)))
          : [];
      const temporaryAngles =
        sectorList.length > 1
          ? sectorList
              .filter(sector => temporaryEdges.has(angleKey(sector.start)))
              .map(sector => sector.start)
          : [];
      const temporaryWidth = Math.max(1, radius.value * temporary.width);
      const temporaryDashes = [];
      for (const angle of temporaryAngles) {
        const dash = radius.value * temporary.dash;
        const gap = radius.value * temporary.gap;
        for (let from = 0; from < radius.value - 1e-6; from += dash + gap) {
          const length = Math.min(dash, radius.value - from);
          if (length < dash * 0.35) break;
          const center = from + length / 2;
          temporaryDashes.push({
            position: [
              world[0] + Math.cos(angle) * center,
              temporary.lift,
              world[2] + Math.sin(angle) * center,
            ],
            rotation: [0, -angle, 0],
            length,
          });
        }
      }
      return {
        id: node.id,
        node,
        radius: radius.value,
        topRadius: topRadius.value,
        thickness: thickness.value,
        position: [world[0], -thickness.value / 2, world[2]],
        sideColor: highlighted ? highlightTone.value : lineColor.value,
        rim: highlighted
          ? { inner: radius.value - rim, outer: radius.value, color: highlightTone.value }
          : null,
        hitRadius: radius.value * (1 + BOARD.cell.hitPad),
        data: { kind: 'cell', node },
        sectors: sectorList,
        dividers,
        temporaryDashes,
        temporaryWidth,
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

  const nodeById = computed(() => {
    const map = new Map();
    for (const node of board.nodes.value) map.set(String(node.id), node);
    return map;
  });

  const tokens = computed(() => {
    const replay = board.movementReplay?.value ?? null;
    const otherViewer =
      replay != null && String(replay.playerId ?? '') !== String(board.viewerId?.value ?? '');
    return board.placedFighters.value.map(token => {
      const world = toWorld(token.x, token.y);
      const fighterId = String(token.fighter.id);
      const originId = otherViewer ? replay.origins?.[fighterId] : null;
      const originNode = originId == null ? null : nodeById.value.get(String(originId));
      const pathNodes =
        otherViewer && Array.isArray(replay.paths?.[fighterId])
          ? replay.paths[fighterId]
              .map(id => nodeById.value.get(String(id)))
              .filter(Boolean)
          : [];
      const path = pathNodes.length > 2 ? pathNodes.map(node => toWorld(node.x, node.y)) : null;
      const from =
        originNode &&
        (String(originId) !== String(token.fighter.currentPosition ?? null) || path)
          ? toWorld(originNode.x, originNode.y)
          : null;
      return {
        key: `${token.playerId}-${token.fighter.id}`,
        token,
        hp: String(Number(token.fighter.currentHp ?? 0)),
        color: token.heroColor || '#141414',
        position: [world[0], 0, world[2]],
        tokenRadius: tokenRadius(radius.value),
        selected: board.isSelectedFighter(token),
        candidate: board.isCandidateFighter(token),
        selectable: board.isSelectableFighter(token),
        picked: board.isPickedFighter(token),
        role: board.fighterRole(token),
        replay: from && replay ? { id: replay.id, from, ...(path ? { path } : {}) } : null,
        data: { kind: 'fighter', token },
      };
    });
  });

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

  // Галка выбранного: зелёно-золотой градиент.
  const checkTexture = ref(verticalGradientTexture(HIGHLIGHTS.check.gradient));

  // Шары ролей: вертикальный градиент в тонах роли (светлее сверху, темнее снизу).
  const orbTextures = {
    attacker: ref(verticalGradientTexture(BATTLE_ROLE_GRADIENTS.attacker)),
    defender: ref(verticalGradientTexture(BATTLE_ROLE_GRADIENTS.defender)),
  };
  const orbTextureOf = role => orbTextures[role]?.value ?? null;

  onBeforeUnmount(() => {
    beamTexture.value?.dispose?.();
    checkTexture.value?.dispose?.();
    for (const texture of Object.values(orbTextures)) texture.value?.dispose?.();
  });

  return {
    cells,
    edges,
    beams,
    tokens,
    markers,
    beamTexture,
    checkTexture,
    orbTextureOf,
    terrainUrls,
    thickness,
    lineColor,
    colors: STROKE,
  };
};
