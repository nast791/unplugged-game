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
      <TresExtrudeGeometry :args="checkArgs" />
      <TresMeshStandardMaterial
        :color="HIGHLIGHTS.check.base"
        :map="texture"
        :roughness="0.45"
        :metalness="0.1"
        :tone-mapped="false"
      />
    </TresMesh>
  </TresGroup>
</template>

<script setup>
// 3D-галка выбранного: размер и толщина как у сердца, на его месте
import { Shape } from 'three';
import { flatShapeUv } from '~/composables/board/useBoardGeometry.js';
import { BOARD, HIGHLIGHTS } from '~/constants/board.js';

const checkShape = new Shape();
checkShape.moveTo(-0.5, -0.02);
checkShape.lineTo(-0.26, -0.26);
checkShape.lineTo(0.5, 0.46);
checkShape.lineTo(0.68, 0.28);
checkShape.lineTo(-0.26, -0.46);
checkShape.lineTo(-0.68, -0.2);
checkShape.closePath();

const checkArgs = [
  checkShape,
  {
    depth: BOARD.heart.depth,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: BOARD.heart.bevel,
    bevelThickness: BOARD.heart.bevel,
    curveSegments: 4,
    UVGenerator: flatShapeUv(-0.52, 0.52),
  },
];

defineProps({
  piece: { type: Object, required: true },
  texture: { type: Object, default: null },
});

const emit = defineEmits(['object-click', 'object-hover', 'object-leave']);
const onClick = event => emit('object-click', event);
const onHover = event => emit('object-hover', event);
const onLeave = event => emit('object-leave', event);
</script>
