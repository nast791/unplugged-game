<template>
  <TresGroup>
    <TresGroup
      v-for="status in items"
      :key="`status-${status.key}`"
      :position="status.position"
    >
      <!-- Как у клетки: боковая грань открыта, картинка приподнята над ней; закрытая крышка давала артефакты. -->
      <TresMesh>
        <TresCylinderGeometry
          :args="[status.radius, status.radius, status.height, 24, 1, true]"
        />
        <TresMeshStandardMaterial
          color="#000000"
          :roughness="0.55"
          :metalness="0.35"
          :tone-mapped="false"
        />
      </TresMesh>
      <TresMesh
        :position="[0, status.height / 2 + 0.015, 0]"
        :rotation="BOARD.flatRotation"
        @pointerenter="onEnter(status.badge, $event)"
        @pointerleave="onLeave"
      >
        <TresCircleGeometry :args="[status.radius, 32]" />
        <TresMeshBasicMaterial
          :map="textureOf(status.art)"
          :transparent="true"
          :depth-write="false"
          :side="DoubleSide"
          :tone-mapped="false"
        />
      </TresMesh>
    </TresGroup>
  </TresGroup>
</template>

<script setup>
// Статусы
import { DoubleSide } from 'three';
import { BOARD } from '~/constants/board.js';

defineProps({
  items: { type: Array, default: () => [] },
  textureOf: { type: Function, required: true },
});

const emit = defineEmits(['status-enter', 'status-leave']);
const onEnter = (badge, event) => emit('status-enter', badge, event);
const onLeave = () => emit('status-leave');
</script>
