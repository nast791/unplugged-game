<template>
  <section
    ref="wrapRef"
    data-board
    class="relative h-full min-h-96 w-full overflow-hidden"
    @wheel.prevent="onWheel"
    @mousedown="onMouseDown"
    @auxclick.prevent
    @pointerdown="onPointerDown"
    @pointerleave="clearHover"
    @contextmenu.prevent
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
    @webglcontextlost.capture="onContextLost"
  >
    <ClientOnly>
      <TresCanvas
        class="h-full w-full"
        :alpha="true"
        :clear-alpha="0"
        :antialias="true"
        :tone-mapping="NoToneMapping"
        @pointermissed="onMissed"
        @error="onContextLost"
      >
        <TresPerspectiveCamera
          :position="cameraPosition"
          :look-at="cameraTarget"
          :aspect="aspect"
          :fov="BOARD.camera.fov"
          :near="BOARD.camera.near"
          :far="BOARD.camera.far"
        />
        <TresAmbientLight :intensity="1.4" />
        <TresDirectionalLight :position="[260, 520, 320]" :intensity="2.4" />
        <TresDirectionalLight :position="[-300, 240, -260]" :intensity="0.9" />

        <TresGroup>
          <TresMesh
            v-for="edge in edges"
            :key="`edge-${edge.key}`"
            :position="edge.position"
            :rotation="[0, -edge.angle, -Math.PI / 2]"
          >
            <TresCylinderGeometry :args="[edge.radius, edge.radius, edge.length, 12]" />
            <TresMeshStandardMaterial :color="lineColor" :roughness="0.85" />
          </TresMesh>

          <BoardCell
            v-for="cell in cells"
            :key="`cell-${cell.id}`"
            :cell="cell"
            :image-texture-of="imageTextureOf"
            :colors="colors"
            @object-click="onObjectClick"
            @object-hover="onObjectHover"
            @object-leave="onObjectLeave"
          />
        </TresGroup>

        <TresGroup>
          <BoardMarker
            v-for="marker in markers"
            :key="`marker-${marker.key}`"
            :marker="marker"
            :marker-texture-of="markerTextureOf"
          />
        </TresGroup>

        <TresGroup>
          <BoardBeam
            v-for="beam in beams"
            :key="`beam-${beam.id}`"
            :beam="beam"
            :texture="beamTexture"
            :pulse="pulse"
          />
        </TresGroup>

        <TresGroup>
          <BoardToken
            v-for="(piece, index) in tokens"
            :key="piece.key"
            :piece="piece"
            :index="index"
            :hp-badges="hpBadges"
            :check-texture="checkTexture"
            :orb-texture-of="orbTextureOf"
            :portrait-texture-of="portraitTextureOf"
            :hp-texture-of="hpTextureOf"
            @object-click="onObjectClick"
            @object-hover="onObjectHover"
            @object-leave="onObjectLeave"
            @details-hidden="onDetailsHidden"
          />
        </TresGroup>

        <BoardStatuses
          :items="visibleStatusItems"
          :texture-of="imageTextureOf"
          @status-enter="onStatusEnter"
          @status-leave="onStatusLeave"
        />
      </TresCanvas>

      <template #fallback>
        <p class="text-16 p-4 opacity-60">Загрузка доски…</p>
      </template>
    </ClientOnly>

    <BoardTooltip :text="tipText" :point="tipPoint" />
  </section>
</template>

<script setup>
// Доска партии в 3D
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { NoToneMapping } from 'three';
import BoardBeam from '~/components/board/BoardBeam.vue';
import BoardCell from '~/components/board/BoardCell.vue';
import BoardMarker from '~/components/board/BoardMarker.vue';
import BoardStatuses from '~/components/board/BoardStatuses.vue';
import BoardToken from '~/components/board/BoardToken.vue';
import BoardTooltip from '~/components/board/BoardTooltip.vue';
import { useHeroPacks } from '~/composables/api/heroes.js';
import { useBoardCamera } from '~/composables/board/useBoardCamera.js';
import { useBoardDrop } from '~/composables/board/useBoardDrop.js';
import { useBoardHover } from '~/composables/board/useBoardHover.js';
import { useBoardPointer } from '~/composables/board/useBoardPointer.js';
import { useBoardScene } from '~/composables/board/useBoardScene.js';
import { useBoardSession } from '~/composables/board/useBoardSession.js';
import { useBoardStatuses } from '~/composables/board/useBoardStatuses.js';
import { useBoardTextures } from '~/composables/board/useBoardTextures.js';
import { useSettings } from '~/composables/settings/useSettings.js';
import { BOARD } from '~/constants/board.js';

const props = defineProps({
  interactive: { type: Boolean, default: true },
  hpBadges: { type: Boolean, default: false },
});

const emit = defineEmits(['select-node', 'select-fighter', 'context-lost']);

const wrapRef = ref(null);
const size = ref({ width: 1280, height: 800 });

const { board, phase, highlightedCellIds, placementCells } = useBoardSession();
const scene = useBoardScene({ board, phase });
const {
  cells,
  edges,
  beams,
  tokens,
  markers,
  beamTexture,
  checkTexture,
  orbTextureOf,
  terrainUrls,
  lineColor,
  colors,
} = scene;
const hiddenDetails = ref(new Set());
const onDetailsHidden = ({ key, hidden }) => {
  if (hiddenDetails.value.has(key) === hidden) return;
  const next = new Set(hiddenDetails.value);
  if (hidden) next.add(key);
  else next.delete(key);
  hiddenDetails.value = next;
};
const { statusItems, visibleStatusItems: revealedStatusItems } = useBoardStatuses({
  board,
  tokens,
  detailsHidden: hiddenDetails,
});
const statusUrls = computed(() => [
  ...new Set(statusItems.value.map(item => item.art).filter(Boolean)),
]);
const { load: loadHeroPacks, heroPack } = useHeroPacks();
loadHeroPacks();

const portraitUrlOf = token => {
  const fighter = token?.fighter;
  const pack = heroPack(token?.playerId);
  const entry = pack?.fighters?.find(item => item.id === (fighter?.group || fighter?.id));
  return String(entry?.hexPortrait || fighter?.image || '');
};

const { imageTextureOf, portraitTextureOf, markerTextureOf, hpTextureOf } = useBoardTextures({
  terrainUrls,
  statusUrls,
  tokens,
  portraitUrlOf,
});
const visibleStatusItems = computed(() =>
  revealedStatusItems.value.filter(item => imageTextureOf(item.art)),
);
const {
  position: cameraPosition,
  lookAt: cameraTarget,
  aspect,
  panBy,
  tiltBy,
  zoomBy,
  groundPoint,
} = useBoardCamera({ bounds: board.bounds, size });
const { landHints } = useSettings();
const {
  tipPoint,
  tipText,
  clearHover,
  onObjectHover,
  onObjectLeave,
  onStatusEnter,
  onStatusLeave,
} = useBoardHover({ board, wrapRef, landHints });
const { onWheel, onMouseDown, onPointerDown, isClickSuppressed } = useBoardPointer({
  panBy,
  tiltBy,
  zoomBy,
  onHover: clearHover,
});
const { onDragOver, onDragLeave, onDrop } = useBoardDrop({
  wrapRef,
  groundPoint,
  cells,
  board,
  highlightedCellIds,
  placementCells,
  interactive: () => props.interactive,
  clearHover,
  onSelectNode: id => emit('select-node', id),
});

const pulse = board.pulse;

const onObjectClick = event => {
  if (!props.interactive || isClickSuppressed()) return;
  const data = event?.object?.userData;
  if (!data) return;
  if (data.kind === 'cell') {
    emit('select-node', data.node.id);
    return;
  }
  if (data.kind === 'fighter') {
    emit('select-fighter', {
      fighterId: data.token.fighter.id,
      playerId: data.token.playerId,
    });
  }
};

const onMissed = () => {
  if (!props.interactive || isClickSuppressed()) return;
  emit('select-node', null);
};

const onContextLost = event => {
  event?.preventDefault?.();
  emit('context-lost');
};

const measure = () => {
  const element = wrapRef.value;
  if (!element) return;
  size.value = {
    width: Math.max(element.clientWidth, 1),
    height: Math.max(element.clientHeight, 1),
  };
};

let observer = null;

onMounted(() => {
  measure();
  const element = wrapRef.value;
  if (!element || typeof ResizeObserver === 'undefined') {
    window.addEventListener('resize', measure);
    return;
  }
  observer = new ResizeObserver(measure);
  observer.observe(element);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  window.removeEventListener('resize', measure);
});
</script>
