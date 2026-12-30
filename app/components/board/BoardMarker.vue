<template>
  <TresGroup :position="marker.position">
    <TresMesh>
      <TresCylinderGeometry
        :args="[marker.radius, marker.radius, marker.height, 24, 1, true]"
      />
      <TresMeshStandardMaterial
        color="#000000"
        :roughness="0.55"
        :metalness="0.35"
        :tone-mapped="false"
      />
    </TresMesh>
    <TresMesh
      :position="[0, marker.height / 2, 0]"
      :rotation="BOARD.flatRotation"
    >
      <TresCircleGeometry :args="[marker.radius, 32]" />
      <TresMeshBasicMaterial
        :map="markerTextureOf(marker.text)"
        :side="DoubleSide"
        :tone-mapped="false"
      />
    </TresMesh>
  </TresGroup>
</template>

<script setup>
// Номер клетки
import { DoubleSide } from 'three';
import { BOARD } from '~/constants/board.js';

defineProps({
  marker: { type: Object, required: true },
  markerTextureOf: { type: Function, required: true },
});
</script>
