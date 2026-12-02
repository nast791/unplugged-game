<template>
  <section
    ref="wrapRef"
    data-board
    :data-gap="fitPad"
    class="relative h-full min-h-96 w-full overflow-hidden"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
    @wheel.prevent="onWheel"
  >
    <ClientOnly>
      <v-stage v-if="stageReady" ref="stageRef" :config="stageConfig">
        <v-layer ref="boardRef">
          <v-line v-for="(line, index) in edgeLines" :key="`e-${index}`" :config="line" />

          <BoardCell v-for="node in nodes" :key="`n-${node.id}`" :cell="cellConfigsOf(node)" />
        </v-layer>

        <v-layer :config="{ listening: false }">
          <!-- Свечение, кольцо и пульс клетки плюс метки старта — одна подложка под фишками: порядок
               отрисовки тот же, а Konva ругается, когда слоёв больше пяти (каждый слой — своё полотно). -->
          <v-group
            v-for="node in nodes"
            :key="`g-${node.id}`"
            :config="{ x: node.x, y: node.y, listening: false }"
          >
            <v-circle v-if="isActiveCell(node)" :config="cellGlowConfig(node)" />
            <v-circle v-if="isActiveCell(node)" :config="cellRingConfig(node)" />
          </v-group>

          <v-group
            v-for="node in nodes"
            :key="`p-${node.id}`"
            :config="{ x: node.x, y: node.y, listening: false }"
          >
            <v-circle
              v-if="isDropCell(node) || isPulsingCell(node)"
              :config="cellPulseConfig(node)"
            />
          </v-group>

          <v-group :config="{ listening: false, name: 'start-marker' }">
            <template v-for="marker in startMarkersOf" :key="`m-${marker.id}`">
              <v-circle :config="marker.disc" />
              <v-text :config="marker.label" />
            </template>
          </v-group>
        </v-layer>

        <v-layer>
          <v-group
            v-for="token in placedFighters"
            :key="`f-${token.playerId}-${token.fighter.id}`"
            :config="{
              x: token.x,
              y: token.y,
              listening: true,
              cellName: 'fighter',
              fighterId: token.fighter.id,
              ownerId: token.playerId,
              // Наведение живёт в config, а не в `@mouseenter`: группа vue-konva рисует фрагмент,
              // и Vue не может унаследовать такой слушатель — на каждую фишку в консоли висело
              // «Extraneous non-emits event listeners». События Konva читает из этих же ключей.
              onMouseenter: () => hoverFighter(token),
              onMouseleave: clearHoveredFighter,
            }"
          >
            <v-circle v-if="isPulsingFighter(token)" :config="fighterPulseConfig(token)" />
            <v-ellipse :config="fighterShadowConfig(token)" />
            <v-circle :config="fighterHaloConfig(token)" />
            <v-circle :config="fighterBodyConfig(token)" />
            <v-circle :config="fighterRimShadeConfig(token)" />
            <v-circle :config="fighterShineConfig(token)" />
            <v-circle :config="fighterFaceConfig(token)" />
            <v-circle :config="fighterFaceEdgeConfig(token)" />
            <v-group
              v-if="avatarOf(token)"
              :config="{ clipFunc: fighterAvatarClip(token), listening: false }"
            >
              <v-image :config="fighterAvatarConfig(token)" />
            </v-group>
            <v-text v-else :config="fighterLabelConfig(token)" />

            <HealthHeart v-if="hpBadges" :heart="fighterHpHeart(token)" />

            <StatusBadge
              v-for="badge in fighterStatusBadges(token)"
              :key="`s-${badge.id}`"
              :badge="badge"
              @hover="hoverStatus"
              @leave="clearHoveredStatus"
            />
          </v-group>
        </v-layer>

        <v-layer :config="{ listening: false }">
          <v-label v-if="hoveredStatus" :config="statusTipAnchorConfig(hoveredStatus.anchor)">
            <v-tag :config="fighterTipTagConfig()" />
            <v-text :config="statusTipTextConfig(hoveredStatus)" />
          </v-label>
          <v-label v-else-if="hoveredFighter" :config="fighterTipAnchorConfig(hoveredFighter)">
            <v-tag :config="fighterTipTagConfig()" />
            <v-text :config="fighterTipTextConfig(hoveredFighter)" />
          </v-label>
          <v-label v-else-if="hoveredCell" :config="cellTipAnchorConfig(hoveredCell)">
            <v-tag :config="fighterTipTagConfig()" />
            <v-text :config="cellTipTextConfig(hoveredCell)" />
          </v-label>
        </v-layer>
      </v-stage>

      <template #fallback>
        <p class="text-16 p-4 opacity-60">Загрузка доски…</p>
      </template>
    </ClientOnly>
  </section>
</template>

<script setup>
import StatusBadge from '~/components/molecules/game/StatusBadge.vue';
import BoardCell from '~/components/molecules/game/BoardCell.vue';
import HealthHeart from '~/components/molecules/game/HealthHeart.vue';
import { avatarDrawBox, tokenFaceRadius, tokenRadius } from '~/composables/ui/useBoardGeometry.js';
import { useBoardMap } from '~/composables/ui/useBoardMap.js';
import { useBoardView } from '~/composables/ui/useBoardView.js';
import { useFitPad } from '~/composables/ui/useFitPad.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { useSettings } from '~/composables/ui/useSettings.js';

const props = defineProps({
  interactive: { type: Boolean, default: true },
  hpBadges: { type: Boolean, default: false },
  fitUnits: { type: Number, default: 0 },
});

const emit = defineEmits(['select-node', 'select-fighter']);

const {
  view,
  you,
  phase,
  players,
  movement,
  selectedFighterId,
  highlightedCellIds,
  highlightedFighterIds,
  pickedFighterIds,
  framedFighterIds,
  battleRoles,
  placementCells,
  skillWindow,
  expectsFighterPick,
} = useGameSession();

const map = computed(() => view.value?.map ?? null);

const wrapRef = ref(null);
const stageRef = ref(null);
const boardRef = ref(null);
const stageReady = ref(false);
const size = ref({ width: 720, height: 480 });

const {
  nodes,
  bounds,
  radius,
  boardKey,
  cellConfigsOf,
  isActiveCell,
  isPulsingCell,
  isPulsingFighter,
  isDropCell,
  cellGlowConfig,
  cellPulseConfig,
  cellRingConfig,
  pulse,
  pulseActive,
  edgeLines,
  startMarkersOf,
  placedFighters,
  fighterHaloConfig,
  fighterPulseConfig,
  fighterShadowConfig,
  fighterBodyConfig,
  fighterRimShadeConfig,
  fighterFaceConfig,
  fighterFaceEdgeConfig,
  fighterShineConfig,
  fighterLabelConfig,
  fighterHpHeart,
  fighterTipAnchorConfig,
  fighterTipTagConfig,
  fighterTipTextConfig,
  cellTipAnchorConfig,
  cellTipTextConfig,
  cellTipNodeAt,
  fighterStatusBadges,
  statusTipAnchorConfig,
  statusTipTextConfig,
  clickTargetOf,
  cellAt,
  dropCellId,
  setDropCell,
} = useBoardMap({
  map,
  players,
  viewerId: you,
  phase,
  // кто сейчас идёт в пошаговом проходе: его токен рисуется парящим над стоящим (m02680)
  movingFighterIds: computed(() =>
    (movement?.value?.moves || []).map(move => String(move.fighterId)),
  ),
  selectedFighterId,
  highlightedCellIds,
  highlightedFighterIds,
  pickedFighterIds,
  framedFighterIds,
  battleRoles,
  placementCells,
  skillWindow,
  pickFighters: expectsFighterPick,
});

const { pad: fitPad, measure: measureFitPad } = useFitPad(wrapRef, () => props.fitUnits);

const avatars = reactive(new Map());

const avatarOf = token => avatars.get(String(token.fighter.image || '')) || null;

const contentOf = picture => {
  const side = 128;
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(picture, 0, 0, side, side);
  const { data } = ctx.getImageData(0, 0, side, side);
  let left = side;
  let top = side;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      if (data[(y * side + x) * 4 + 3] <= 16) continue;
      if (x < left) left = x;
      if (y < top) top = y;
      if (x > right) right = x;
      if (y > bottom) bottom = y;
    }
  }
  if (right < left || bottom < top) return null;
  const k = (picture.naturalWidth || side) / side;
  return {
    x: left * k,
    y: top * k,
    width: (right - left + 1) * k,
    height: (bottom - top + 1) * k,
  };
};

const loadAvatars = () => {
  const urls = new Set(placedFighters.value.map(token => token.fighter.image).filter(Boolean));
  for (const url of urls) {
    if (avatars.has(url)) continue;
    const picture = new Image();
    picture.onload = () => avatars.set(url, { picture, content: contentOf(picture) });
    picture.src = url;
  }
};

watch(() => placedFighters.value.map(token => token.fighter.image || '').join('|'), loadAvatars, {
  immediate: true,
});

const fighterAvatarClip = () => {
  const edgeR = tokenRadius(radius.value);
  return ctx => {
    ctx.beginPath();
    ctx.arc(0, 0, edgeR, 0, Math.PI * 2, false);
    ctx.closePath();
  };
};

const fighterAvatarConfig = token => {
  const avatar = avatarOf(token);
  return {
    image: avatar?.picture || null,
    ...avatarDrawBox(tokenFaceRadius(radius.value), avatar?.picture, avatar?.content),
    listening: false,
  };
};

const hoveredFighter = ref(null);

const hoverFighter = token => {
  hoveredFighter.value = token;
};

const clearHoveredFighter = () => {
  hoveredFighter.value = null;
};

/**
 * Плашка статуса у фишки: подсказка с описанием эффекта показывается **только** при наведении на саму
 * плашку — в подсказке бойца статусов нет (правило владельца). Плашка внутри группы бойца, поэтому
 * наведение на неё сначала поднимает `hoveredFighter`; слой подсказок выбирает статус первым.
 */
const hoveredStatus = ref(null);

const hoverStatus = badge => {
  hoveredStatus.value = badge;
};

const clearHoveredStatus = () => {
  hoveredStatus.value = null;
};

/**
 * Подсказка клетки — земли под курсором. Наведение читает **стадия**, а не фигуры клеток: клетки лежат
 * в кэшированном слое, и слушатель на каждой из них — лишний вес. Под видимой фишкой подсказки нет
 * (`cellTipNodeAt`), там своя подсказка бойца. Сама подсказка — настройка (`useSettings().landHints`),
 * по умолчанию выключена.
 */
const { landHints } = useSettings();

const hoveredCell = ref(null);

const onStageMouseMove = () => {
  if (!landHints.value) return;
  // координаты курсора берём у стадии: событие Konva — не DOM-событие, у него нет `clientX`
  const point = stageRef.value?.getNode?.()?.getPointerPosition?.() ?? null;
  hoveredCell.value = cellTipNodeAt(point, stageTransform());
};

const clearHoveredCell = () => {
  hoveredCell.value = null;
};

// Выключили в настройках прямо во время партии — висящая подсказка должна исчезнуть сразу.
watch(landHints, enabled => {
  if (!enabled) clearHoveredCell();
});

const fitPadUnits = computed(() => {
  const units = Number(props.fitUnits) || 0;
  const width = Number(size.value.width) || 0;
  if (!units || !width) return 0;
  return Math.round((width / (width < 767 ? 360 : 1920)) * units);
});

const { stageConfig, zoomIn, zoomOut, onDragMove } = useBoardView({
  size,
  bounds,
  fitPad: computed(() => (Number(props.fitUnits) > 0 ? fitPadUnits.value : fitPad.value)),
});

// Пока поле тянут, подсказка о землях устарела бы: курсор над клеткой, которой там больше нет.
const onStageDragMove = event => {
  clearHoveredCell();
  onDragMove(event);
};

// Разрешение кэша. Без зума предел 2 (битмап квадратичен по площади: 17 МБ на 2×, 39 на 3×, 69 на 4×),
// при зуме — до 3, иначе доска растягивает старый битмап и клетки мылятся. Значения **ступенчатые**:
// непрерывное разрешение заставляло кэш пересобираться по ходу жеста, и зум шёл рывками.
const CACHE_RATIO_STEPS = [1, 1.5, 2, 2.5, 3];
const CACHE_ZOOM_FROM = 1.2;
const CACHE_DPR_MIN = 0.5;
// Пересборка кэша во время жеста — это остановка кадра на 10–25 мс плюс аллокация десятков мегабайт
// (сцена и hit-холст), поэтому ждём, пока зум устоится, и делаем это в простое браузера.
const CACHE_ZOOM_SETTLE = 800;
const cachedRatio = ref(0);

const boardNode = () => boardRef.value?.getNode?.() ?? null;

const cachePixelRatio = () => {
  const scale = Number(stageConfig.value?.scaleX) || 1;
  const dpr = Number(globalThis.devicePixelRatio) || 1;
  const wanted = Math.max(CACHE_DPR_MIN, dpr * scale);
  const cap = scale > CACHE_ZOOM_FROM ? CACHE_RATIO_STEPS.at(-1) : 2;

  // ближайшая ступень сверху, но не выше предела: разрешений конечное число, и кэш не дёргается
  return CACHE_RATIO_STEPS.find(step => step >= Math.min(wanted, cap)) ?? cap;
};

const syncBoardCache = () => {
  const layer = boardNode();
  if (typeof layer?.cache !== 'function') return;
  const ratio = cachePixelRatio();
  // пересобираем, только если разрешение заметно выросло (стало мыльно) или заметно упало
  // (битмап держит лишнюю память); мелкие шаги зума не трогают кэш
  const stale =
    !cachedRatio.value || ratio > cachedRatio.value * 1.2 || ratio < cachedRatio.value * 0.7;
  if (!stale) return;
  layer.cache({ pixelRatio: ratio });
  cachedRatio.value = ratio;
  layer.batchDraw();
};

let cacheTimer = null;
let zoomCacheTimer = null;

/** Пересборка по изменению карты: быстрая, зум тут ни при чём. */
const scheduleBoardCache = () => {
  clearTimeout(cacheTimer);
  cacheTimer = setTimeout(syncBoardCache, 160);
};

/** Пересборка по зуму: ждём, пока жест закончится, и уходим в простой — иначе зум идёт рывками. */
const scheduleZoomCache = () => {
  clearTimeout(zoomCacheTimer);
  zoomCacheTimer = setTimeout(() => {
    if (typeof globalThis.requestIdleCallback === 'function') {
      globalThis.requestIdleCallback(() => syncBoardCache(), { timeout: 400 });
      return;
    }
    syncBoardCache();
  }, CACHE_ZOOM_SETTLE);
};

const dropBoardCache = () => {
  cachedRatio.value = 0;
  pulseCache = null;
  scheduleBoardCache();
};

watch(boardKey, dropBoardCache, { flush: 'post' });
watch(() => Number(stageConfig.value?.scaleX) || 1, scheduleZoomCache);

const containerPoint = event => {
  const rect = wrapRef.value?.getBoundingClientRect?.();
  if (!rect) return null;
  return { x: Number(event?.clientX) - rect.left, y: Number(event?.clientY) - rect.top };
};

const stageTransform = () => {
  const stage = stageRef.value?.getNode?.() ?? null;
  return {
    x: Number(stage?.x?.() ?? 0) || 0,
    y: Number(stage?.y?.() ?? 0) || 0,
    scaleX: Number(stage?.scaleX?.() ?? 1) || 1,
    scaleY: Number(stage?.scaleY?.() ?? 1) || 1,
  };
};

const cellAtEvent = event => cellAt(containerPoint(event), stageTransform());

const onWheel = event => {
  clearHoveredCell();
  const point = containerPoint(event);
  if (!point) return;
  if (Number(event.deltaY) < 0) zoomIn(point);
  else zoomOut(point);
};

const onStageClick = event => {
  if (!props.interactive) return;
  const pick = clickTargetOf(event?.target);
  if (!pick) {
    emit('select-node', null);
    return;
  }
  if (pick.kind === 'fighter') {
    emit('select-fighter', { fighterId: pick.fighterId, playerId: pick.playerId });
    return;
  }
  emit('select-node', pick.cellId);
};

const allowedDropCells = computed(() => {
  const cells = new Set((highlightedCellIds.value || []).map(String));
  for (const cell of placementCells.value || []) {
    if (cell?.occupied !== true) cells.add(String(cell.id));
  }
  return cells;
});

const dropTargetOf = event => {
  const id = cellAtEvent(event);
  if (id == null) return null;
  return allowedDropCells.value.has(String(id)) ? id : null;
};

const onDragOver = event => {
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  // при перетаскивании карты `mousemove` не приходит — иначе подсказка о землях застыла бы на экране
  clearHoveredCell();
  if (!props.interactive) return;
  const next = dropTargetOf(event);
  if (String(dropCellId.value ?? '') !== String(next ?? '')) setDropCell(next);
};

const onDragLeave = () => {
  setDropCell(null);
  clearHoveredCell();
};

const clearDropCell = () => {
  setDropCell(null);
};

const PULSE_PERIOD = 1500;

let pulseCache = null;

const pulseKey = computed(() =>
  nodes.value
    .filter(node => isPulsingCell(node))
    .map(node => node.id)
    .join(','),
);

watch(pulseKey, () => (pulseCache = null), { flush: 'post' });

const pulseRings = () => {
  if (pulseCache) return pulseCache;
  const stage = stageRef.value?.getNode?.();
  if (typeof stage?.find !== 'function') return [];
  pulseCache = stage.find(entry => entry.getAttr?.('pulseRing') === true) ?? [];
  return pulseCache;
};

const applyPulse = () => {
  const rings = pulseRings();
  if (!rings.length) return;
  const wave = (Date.now() % PULSE_PERIOD) / PULSE_PERIOD;
  const layers = new Set();
  for (const ring of rings) {
    const base = Number(ring.getAttr('baseRadius')) || 0;
    const near = Number(ring.getAttr('pulseNear')) || 0;
    const far = Number(ring.getAttr('pulseFar')) || 0;
    ring.radius(base + near + (far - near) * wave);
    ring.strokeWidth(Number(ring.getAttr('pulseWidth')) || 0);
    ring.opacity((Number(ring.getAttr('pulsePeak')) || 0) * (1 - wave) ** 1.4);
    layers.add(ring.getLayer());
  }
  for (const layer of layers) layer?.batchDraw();
};

const onDrop = event => {
  event.preventDefault();
  clearHoveredCell();
  const id = dropCellId.value ?? (props.interactive ? dropTargetOf(event) : null);
  setDropCell(null);
  if (id == null) return;
  const node = nodes.value.find(entry => String(entry.id) === String(id));
  emit('select-node', node ? node.id : id);
};

watch(
  stageRef,
  (stage, previous) => {
    previous?.getNode?.()?.off('click tap', onStageClick);
    previous?.getNode?.()?.off('dragmove', onStageDragMove);
    previous?.getNode?.()?.off('mousemove', onStageMouseMove);
    previous?.getNode?.()?.off('mouseleave', clearHoveredCell);
    stage?.getNode?.()?.on('click tap', onStageClick);
    stage?.getNode?.()?.on('dragmove', onStageDragMove);
    stage?.getNode?.()?.on('mousemove', onStageMouseMove);
    // `mouseleave` у стадии — уход курсора с доски целиком; `mouseout` здесь не годится: он приходит
    // и при переходе между фигурами и гасил бы подсказку на каждом движении
    stage?.getNode?.()?.on('mouseleave', clearHoveredCell);
    if (stage) scheduleBoardCache();
  },
  { flush: 'post' },
);

const updateSize = () => {
  const el = wrapRef.value;
  if (!el) return;
  size.value = {
    width: Math.max(el.clientWidth, 360),
    height: Math.max(el.clientHeight, 360),
  };
  measureFitPad();
};

let resizeObserver;

watch([dropCellId, pulse, pulseActive], () => applyPulse(), { flush: 'post' });

onMounted(() => {
  stageReady.value = true;
  updateSize();
  document.addEventListener('dragend', clearDropCell);
  const el = wrapRef.value;
  if (!el || typeof ResizeObserver === 'undefined') return;
  resizeObserver = new ResizeObserver(() => updateSize());
  resizeObserver.observe(el);
});

onBeforeUnmount(() => {
  stageRef.value?.getNode?.()?.off('click tap', onStageClick);
  stageRef.value?.getNode?.()?.off('dragmove', onStageDragMove);
  stageRef.value?.getNode?.()?.off('mousemove', onStageMouseMove);
  stageRef.value?.getNode?.()?.off('mouseleave', clearHoveredCell);
  document.removeEventListener('dragend', clearDropCell);
  clearTimeout(cacheTimer);
  resizeObserver?.disconnect();
});
</script>
