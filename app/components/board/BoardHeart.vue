<template>
  <TresGroup
    :position="[
      piece.tokenRadius * BOARD.heart.offset,
      piece.tokenRadius * BOARD.token.height + 0.02,
      piece.tokenRadius * BOARD.heart.offset,
    ]"
  >
    <TresMesh
      :rotation="BOARD.flatRotation"
      :scale="[
        piece.tokenRadius * BOARD.heart.size,
        piece.tokenRadius * BOARD.heart.size,
        piece.tokenRadius * BOARD.heart.size,
      ]"
      :user-data="piece.data"
      @click="onClick"
      @pointerenter="onHover"
      @pointerleave="onLeave"
    >
      <TresExtrudeGeometry :args="heartArgs" />
      <TresMeshStandardMaterial
        :color="BOARD.heart.color"
        :roughness="0.45"
        :metalness="0.15"
        :tone-mapped="false"
      />
    </TresMesh>
    <TresMesh
      :position="[
        0,
        piece.tokenRadius *
          BOARD.heart.size *
          (BOARD.heart.depth + BOARD.heart.bevel) +
          0.015,
        0,
      ]"
      :rotation="BOARD.flatRotation"
    >
      <TresPlaneGeometry
        :args="[
          piece.tokenRadius * BOARD.heart.label,
          piece.tokenRadius * BOARD.heart.label,
        ]"
      />
      <TresMeshBasicMaterial
        :map="hpTextureOf(piece.hp)"
        :transparent="true"
        :depth-write="false"
        :tone-mapped="false"
      />
    </TresMesh>
  </TresGroup>
</template>

<script setup>
// Сердце
import { Shape } from 'three';
import { BOARD } from '~/constants/board.js';

const heartShape = new Shape();
heartShape.moveTo(0, -0.5);
heartShape.bezierCurveTo(-0.62, -0.12, -0.56, 0.44, -0.28, 0.44);
heartShape.bezierCurveTo(-0.08, 0.44, 0, 0.24, 0, 0.12);
heartShape.bezierCurveTo(0, 0.24, 0.08, 0.44, 0.28, 0.44);
heartShape.bezierCurveTo(0.56, 0.44, 0.62, -0.12, 0, -0.5);
const heartArgs = [
  heartShape,
  {
    depth: BOARD.heart.depth,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: BOARD.heart.bevel,
    bevelThickness: BOARD.heart.bevel,
    curveSegments: 12,
  },
];

defineProps({
  piece: { type: Object, required: true },
  hpTextureOf: { type: Function, required: true },
});

const emit = defineEmits(['object-click', 'object-hover', 'object-leave']);
const onClick = event => emit('object-click', event);
const onHover = event => emit('object-hover', event);
const onLeave = event => emit('object-leave', event);
</script>
