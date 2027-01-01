<template>
  <TresGroup :position="position">
    <TresGroup :position="[0, bodyY, 0]" :rotation="[0, spin, 0]">
      <TresGroup :rotation="[0, 0, tiltZ]">
        <TresGroup :rotation="[tiltX, 0, 0]">
          <TresGroup :position="[0, -discHeight / 2, 0]">
            <TresMesh>
              <TresLatheGeometry :args="[tokenProfile, 32]" />
              <TresMeshStandardMaterial
                :color="piece.color"
                :roughness="0.55"
                :metalness="0"
                :tone-mapped="false"
              />
            </TresMesh>

            <TresMesh
              :position="[0, piece.tokenRadius * BOARD.token.height + 0.02, 0]"
              :rotation="BOARD.flatRotation"
            >
              <TresCircleGeometry :args="[piece.tokenRadius * BOARD.token.radius, 32]" />
              <TresMeshBasicMaterial
                :map="portraitTextureOf(piece.token)"
                :transparent="true"
                :depth-write="false"
                :tone-mapped="false"
              />
            </TresMesh>

            <TresGroup :rotation="[0, 0, Math.PI]">
              <TresMesh :position="[0, 0.02, 0]" :rotation="BOARD.flatRotation">
                <TresCircleGeometry :args="[piece.tokenRadius * BOARD.token.radius, 32]" />
                <TresMeshBasicMaterial
                  :map="portraitTextureOf(piece.token)"
                  :transparent="true"
                  :depth-write="false"
                  :tone-mapped="false"
                />
              </TresMesh>
            </TresGroup>

            <TresMesh
              :position="[0, piece.tokenRadius * BOARD.token.height * 0.5, 0]"
              :user-data="piece.data"
              @click="onClick"
              @pointerenter="onHover"
              @pointerleave="onLeave"
            >
              <TresBoxGeometry
                :args="[
                  piece.tokenRadius * BOARD.token.radius * 2,
                  piece.tokenRadius * BOARD.token.height,
                  piece.tokenRadius * BOARD.token.radius * 2,
                ]"
              />
              <TresMeshBasicMaterial
                :transparent="true"
                :opacity="0"
                :depth-write="false"
                :color-write="false"
                :tone-mapped="false"
              />
            </TresMesh>

            <BoardOrb
              v-if="settled && !piece.candidate && !piece.selected && !piece.selectable && !piece.picked && piece.role"
              :piece="piece"
              :texture="orbTextureOf?.(piece.role) ?? null"
              @object-click="onClick"
              @object-hover="onHover"
              @object-leave="onLeave"
            />

            <BoardCheck
              v-if="showCheck && piece.picked"
              :piece="piece"
              :texture="checkTexture"
              @object-click="onClick"
              @object-hover="onHover"
              @object-leave="onLeave"
            />
          </TresGroup>
        </TresGroup>
      </TresGroup>
    </TresGroup>

    <BoardHeart
      v-if="hpBadges && settled && !piece.selected && !piece.selectable && !piece.picked"
      :piece="piece"
      :hp-texture-of="hpTextureOf"
      @object-click="onClick"
      @object-hover="onHover"
      @object-leave="onLeave"
    />
  </TresGroup>
</template>

<script setup>
// Фишка бойца
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Vector2 } from 'three';
import BoardCheck from '~/components/board/BoardCheck.vue';
import BoardHeart from '~/components/board/BoardHeart.vue';
import BoardOrb from '~/components/board/BoardOrb.vue';
import { useSettings } from '~/composables/settings/useSettings.js';
import { BOARD } from '~/constants/board.js';

const props = defineProps({
  piece: { type: Object, required: true },
  index: { type: Number, default: 0 },
  hpBadges: { type: Boolean, default: false },
  checkTexture: { type: Object, default: null },
  orbTextureOf: { type: Function, default: null },
  portraitTextureOf: { type: Function, required: true },
  hpTextureOf: { type: Function, required: true },
});

const { duration } = useSettings();
const emit = defineEmits(['object-click', 'object-hover', 'object-leave', 'details-hidden']);
let detailsMounted = false;

// Сердце, статусы и шар роли показываем только после приземления: пока фишка парит, вращается
// на ребре или летит по маршруту, они скрыты.
const settled = ref(true);
const setSettled = value => {
  if (settled.value === value) return;
  settled.value = value;
  if (detailsMounted) {
    emit('details-hidden', { key: props.piece.key, hidden: !value });
  }
};
onMounted(() => {
  detailsMounted = true;
  emit('details-hidden', { key: props.piece.key, hidden: !settled.value });
});

const tokenProfile = computed(() => {
  const radius = props.piece.tokenRadius * BOARD.token.radius;
  const height = props.piece.tokenRadius * BOARD.token.height;
  const bevel = props.piece.tokenRadius * BOARD.token.bevel;
  const flat = radius - bevel;
  const segments = BOARD.token.bevelSegments;
  const points = [new Vector2(0, 0), new Vector2(flat, 0)];

  for (let step = 1; step <= segments; step += 1) {
    const angle = (Math.PI / 2) * (step / segments);
    points.push(new Vector2(flat + Math.sin(angle) * bevel, bevel - Math.cos(angle) * bevel));
  }
  points.push(new Vector2(radius, height - bevel));
  for (let step = 1; step <= segments; step += 1) {
    const angle = (Math.PI / 2) * (step / segments);
    points.push(
      new Vector2(flat + Math.cos(angle) * bevel, height - bevel + Math.sin(angle) * bevel),
    );
  }
  points.push(new Vector2(0, height));

  return points;
});

const discRadius = computed(() => props.piece.tokenRadius * BOARD.token.radius);
const discHeight = computed(() => props.piece.tokenRadius * BOARD.token.height);
const position = ref([...props.piece.position]);
let lastCell = props.piece.token.fighter?.currentPosition ?? null;

let moveFrame = null;
let moveStartedAt = null;
let moveFrom = [0, 0, 0];
let moveTo = [0, 0, 0];
let movePath = [];
let moveSegment = 0;
let moving = false;

const stopMove = () => {
  if (moveFrame == null) return;
  cancelAnimationFrame(moveFrame);
  moveFrame = null;
};

const stepMove = now => {
  if (moveStartedAt == null) moveStartedAt = now;
  const total = Math.max(1, duration('tokenMove'));
  const progress = Math.min(1, (now - moveStartedAt) / total);
  const eased = progress * progress * (3 - 2 * progress);
  const arc = Math.sin(Math.PI * progress) * props.piece.tokenRadius * BOARD.token.hop;
  position.value = [
    moveFrom[0] + (moveTo[0] - moveFrom[0]) * eased,
    moveFrom[1] + (moveTo[1] - moveFrom[1]) * eased + arc,
    moveFrom[2] + (moveTo[2] - moveFrom[2]) * eased,
  ];
  if (progress >= 1) {
    moveSegment += 1;
    if (moveSegment < movePath.length - 1) {
      moveFrom = [...movePath[moveSegment]];
      moveTo = [...movePath[moveSegment + 1]];
      moveStartedAt = null;
      moveFrame = requestAnimationFrame(stepMove);
      return;
    }
    moveFrame = null;
    moving = false;
    position.value = [...props.piece.position];
    setSettled(mode === 'idle');
    return;
  }
  moveFrame = requestAnimationFrame(stepMove);
};

const startPath = points => {
  stopMove();
  moving = true;
  setSettled(false);
  const last = points.length - 1;
  const transitLift = points.length > 2 ? props.piece.tokenRadius * BOARD.token.hover : 0;
  // Промежуточные клетки маршрута фишка проходит на подъёме: не ложится на чужую фишку,
  // а только финальная клетка — посадка.
  movePath = points.map((point, index) => [
    point[0],
    (Number(point[1]) || 0) + (index > 0 && index < last ? transitLift : 0),
    point[2],
  ]);
  moveSegment = 0;
  moveFrom = [...movePath[0]];
  moveTo = [...(movePath[1] ?? movePath[0])];
  moveStartedAt = null;
  moveFrame = requestAnimationFrame(stepMove);
};

const startMove = (target, from = position.value) => startPath([from, target]);

watch(
  () => [props.piece.token.fighter?.currentPosition, props.piece.position],
  ([cell, target]) => {
    if (String(cell ?? '') !== String(lastCell ?? '')) {
      lastCell = cell;
      startMove(target);
      return;
    }
    if (moveFrame == null) position.value = [...target];
  },
  { immediate: true },
);

watch(
  () => props.piece.replay?.id ?? null,
  (id, previous) => {
    if (id == null || id === previous) return;
    const path = props.piece.replay?.path;
    if (Array.isArray(path) && path.length > 2) {
      startPath(path);
      return;
    }
    const from = props.piece.replay?.from;
    if (!from) return;
    startMove([...props.piece.position], [...from]);
  },
);

const lift = ref(0);
const tiltX = ref(0);
const tiltZ = ref(0);
const spin = ref(0);
const showCheck = ref(false);

const bodyY = computed(() => {
  const radius = discRadius.value;
  const height = discHeight.value;
  const cosTilt = Math.cos(tiltX.value) * Math.cos(tiltZ.value);
  const sinTilt = Math.sqrt(Math.max(0, 1 - cosTilt * cosTilt));
  return height / 2 + lift.value + radius * sinTilt + (height / 2) * (cosTilt - 1);
});

const ease = value => value * value * (3 - 2 * value);
const clamp = value => Math.min(1, Math.max(0, value));
const TURN = Math.PI * 2;
const wrapAngle = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

let frame = null;
let startedAt = null;
let mode = 'idle';
let from = { lift: 0, tiltX: 0, tiltZ: 0, spin: 0 };

const schedule = () => {
  if (frame != null || mode === 'idle') return;
  frame = requestAnimationFrame(step);
};

const stop = () => {
  if (frame != null) {
    cancelAnimationFrame(frame);
    frame = null;
  }
  startedAt = null;
};

const snapshot = () => ({
  lift: lift.value,
  tiltX: tiltX.value,
  tiltZ: tiltZ.value,
  spin: spin.value,
});

const enterIdle = () => {
  mode = 'idle';
  stop();
  lift.value = 0;
  tiltX.value = 0;
  tiltZ.value = 0;
  spin.value = 0;
  showCheck.value = false;
  setSettled(!moving);
};

const enterHover = () => {
  mode = 'hover';
  startedAt = null;
  from = snapshot();
  showCheck.value = false;
  setSettled(false);
  schedule();
};

const enterEdge = () => {
  mode = 'edge';
  startedAt = null;
  from = snapshot();
  showCheck.value = false;
  setSettled(false);
  schedule();
};

const enterFall = () => {
  mode = 'fall';
  startedAt = null;
  from = snapshot();
  showCheck.value = false;
  setSettled(false);
  schedule();
};

const step = now => {
  frame = null;
  if (mode === 'idle') return;
  if (startedAt == null) startedAt = now;

  const elapsed = Math.max(0, now - startedAt);
  const radius = props.piece.tokenRadius;
  const riseMs = Math.max(1, duration('tokenRise'));

  if (mode === 'hover') {
    const rise = ease(clamp(elapsed / riseMs));
    const bobPhase = (elapsed / Math.max(1, duration('tokenBob'))) * Math.PI * 2;
    const targetLift = radius * BOARD.token.hover;
    const bob = Math.sin(bobPhase) * radius * BOARD.token.buzzLift;
    lift.value = from.lift + (targetLift + bob - from.lift) * rise;
    tiltX.value = from.tiltX * (1 - rise);
    tiltZ.value = from.tiltZ * (1 - rise);
    const spinTarget = Math.round(from.spin / TURN) * TURN;
    spin.value = from.spin + (spinTarget - from.spin) * rise;
    if (rise >= 1) spin.value = 0;
    showCheck.value = rise >= 1;
  }

  if (mode === 'edge') {
    const rise = ease(clamp(elapsed / riseMs));
    const period = Math.max(1, duration('tokenSpin')) / 1000;
    const phase = wrapAngle(((props.index * BOARD.token.spin.phase) / period) * TURN);
    const edgeTilt = (BOARD.token.spin.tilt * Math.PI) / 180;
    tiltX.value = from.tiltX + (edgeTilt - from.tiltX) * rise;
    tiltZ.value = from.tiltZ * (1 - rise);
    lift.value = from.lift + (radius * BOARD.token.spin.clearance - from.lift) * rise;
    if (rise < 1) {
      spin.value = from.spin + (phase - from.spin) * rise;
    } else {
      const since = Math.max(0, elapsed - riseMs) / 1000;
      spin.value = phase + (since / period) * TURN;
    }
  }

  if (mode === 'fall') {
    const fall = clamp(elapsed / Math.max(1, duration('tokenFall')));
    const drop = fall * fall;
    lift.value = from.lift * (1 - drop);
    tiltX.value = from.tiltX * (1 - fall);
    tiltZ.value = from.tiltZ * (1 - fall);
    const spinTarget = Math.round(from.spin / TURN) * TURN;
    spin.value = from.spin + (spinTarget - from.spin) * fall;
    if (fall >= 1) {
      enterIdle();
      return;
    }
  }

  schedule();
};

const desiredMode = () => {
  if (props.piece.selected || props.piece.picked) return 'hover';
  if (props.piece.selectable) return 'edge';
  return 'idle';
};

const applyMode = () => {
  const next = desiredMode();
  if (next === mode) return;
  if (next === 'hover') {
    enterHover();
    return;
  }
  if (next === 'edge') {
    enterEdge();
    return;
  }
  if (mode === 'fall') return;
  if (mode === 'hover' || mode === 'edge') enterFall();
};

watch(
  () => [
    props.piece.selected === true,
    props.piece.picked === true,
    props.piece.selectable === true,
  ],
  applyMode,
  { immediate: true, flush: 'sync' },
);

onBeforeUnmount(() => {
  stopMove();
  mode = 'idle';
  stop();
});

const onClick = event => emit('object-click', event);
const onHover = event => emit('object-hover', event);
const onLeave = event => emit('object-leave', event);
</script>
