<template>
  <TresGroup
    :position="[
      0,
      piece.tokenRadius * (BOARD.token.height + BOARD.orb.gap + BOARD.orb.radius) + bob,
      0,
    ]"
  >
    <TresMesh
      :user-data="piece.data"
      @click="onClick"
      @pointerenter="onHover"
      @pointerleave="onLeave"
    >
      <TresSphereGeometry :args="[piece.tokenRadius * BOARD.orb.radius, 24, 16]" />
      <TresMeshStandardMaterial
        :color="texture ? '#ffffff' : BATTLE_ROLE_COLORS[piece.role]"
        :map="texture"
        :roughness="0.35"
        :metalness="0.15"
        :tone-mapped="false"
      />
    </TresMesh>
  </TresGroup>
</template>

<script setup>
// 3D-шар роли бойца: градиент в цвете роли и едва заметное покачивание
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { BATTLE_ROLE_COLORS } from '#shared/constants/tuning.js';
import { useSettings } from '~/composables/settings/useSettings.js';
import { BOARD } from '~/constants/board.js';

const props = defineProps({
  piece: { type: Object, required: true },
  texture: { type: Object, default: null },
});

const { duration } = useSettings();
const bob = ref(0);
let frame = null;
let startedAt = null;

const step = now => {
  if (startedAt == null) startedAt = now;
  const phase = ((now - startedAt) / Math.max(1, duration('orbBob'))) * Math.PI * 2;
  bob.value = Math.sin(phase) * props.piece.tokenRadius * BOARD.orb.bob;
  frame = requestAnimationFrame(step);
};

onMounted(() => {
  frame = requestAnimationFrame(step);
});

onBeforeUnmount(() => {
  if (frame != null) cancelAnimationFrame(frame);
  frame = null;
});

const emit = defineEmits(['object-click', 'object-hover', 'object-leave']);
const onClick = event => emit('object-click', event);
const onHover = event => emit('object-hover', event);
const onLeave = event => emit('object-leave', event);
</script>
