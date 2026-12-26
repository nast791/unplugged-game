<template>
  <TresGroup>
    <TresMesh
      :position="cell.position"
      :user-data="cell.data"
      @click="onClick"
      @pointerenter="onHover"
      @pointerleave="onLeave"
    >
      <TresCylinderGeometry
        :args="[
          cell.radius,
          cell.radius,
          cell.thickness,
          BOARD.cell.radialSegments,
          1,
          true,
        ]"
      />
      <TresMeshStandardMaterial
        :color="cell.sideColor"
        :roughness="0.9"
        :metalness="0.04"
      />
    </TresMesh>

    <TresMesh
      v-for="(sector, index) in cell.sectors"
      :key="`sector-${cell.id}-${index}`"
      :position="[cell.position[0], 0.015, cell.position[2]]"
      :rotation="BOARD.flatRotation"
      :user-data="cell.data"
      @click="onClick"
      @pointerenter="onHover"
      @pointerleave="onLeave"
    >
      <TresCircleGeometry
        :args="[cell.topRadius, 48, -sector.end, sector.end - sector.start]"
      />
      <TresMeshBasicMaterial
        v-if="imageTextureOf(sector.tile)"
        :map="imageTextureOf(sector.tile)"
        :side="DoubleSide"
        :tone-mapped="false"
      />
      <TresMeshStandardMaterial
        v-else
        :color="sector.color"
        :roughness="0.9"
        :side="DoubleSide"
      />
    </TresMesh>

    <TresMesh
      v-for="(sector, index) in cell.sectors.filter(entry => entry.temporary)"
      :key="`temporary-${cell.id}-${index}`"
      :position="[cell.position[0], 0.3, cell.position[2]]"
      :rotation="BOARD.flatRotation"
    >
      <TresRingGeometry
        :args="[
          cell.topRadius * 0.72,
          cell.topRadius,
          32,
          1,
          -sector.end,
          sector.end - sector.start,
        ]"
      />
      <TresMeshBasicMaterial
        color="#F7C846"
        :transparent="true"
        :opacity="0.5"
        :side="DoubleSide"
        :depth-write="false"
      />
    </TresMesh>

    <TresMesh
      v-for="(angle, index) in cell.dividers"
      :key="`divider-${cell.id}-${index}`"
      :position="[
        cell.position[0] + (Math.cos(angle) * cell.radius) / 2,
        0.03,
        cell.position[2] + (Math.sin(angle) * cell.radius) / 2,
      ]"
      :rotation="[0, -angle, 0]"
    >
      <TresBoxGeometry :args="[cell.radius, 1, Math.max(1, cell.radius * 0.018)]" />
      <TresMeshBasicMaterial :color="colors.edgeLineColor" />
    </TresMesh>

    <TresMesh
      :position="[
        cell.position[0],
        cell.position[1] - cell.thickness / 2,
        cell.position[2],
      ]"
      :rotation="BOARD.flatRotation"
    >
      <TresCircleGeometry :args="[cell.radius, 48]" />
      <TresMeshBasicMaterial :color="cell.sideColor" :side="DoubleSide" />
    </TresMesh>
  </TresGroup>
</template>

<script setup>
import { DoubleSide } from 'three';
import { BOARD } from '~/constants/board.js';

defineProps({
  cell: { type: Object, required: true },
  imageTextureOf: { type: Function, required: true },
  colors: { type: Object, required: true },
});

const emit = defineEmits(['object-click', 'object-hover', 'object-leave']);
const onClick = event => emit('object-click', event);
const onHover = event => emit('object-hover', event);
const onLeave = event => emit('object-leave', event);
</script>
