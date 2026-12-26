<template>
  <TresGroup :position="piece.position">
    <TresMesh :position="[0, piece.tokenRadius * BOARD.token.height * 0.5, 0]">
      <TresCylinderGeometry
        :args="[
          piece.tokenRadius * BOARD.token.radius,
          piece.tokenRadius * BOARD.token.radius,
          piece.tokenRadius * BOARD.token.height,
          32,
          1,
          true,
        ]"
      />
      <TresMeshStandardMaterial
        :color="piece.color"
        :roughness="0.55"
        :metalness="0.2"
        :tone-mapped="false"
      />
    </TresMesh>

    <TresMesh
      :position="[0, piece.tokenRadius * BOARD.token.height, 0]"
      :rotation="BOARD.flatRotation"
    >
      <TresCircleGeometry :args="[piece.tokenRadius * BOARD.token.radius, 32]" />
      <TresMeshStandardMaterial
        :color="piece.color"
        :roughness="0.7"
        :side="DoubleSide"
        :tone-mapped="false"
      />
    </TresMesh>

    <TresMesh
      :position="[0, piece.tokenRadius * BOARD.token.height + 0.02, 0]"
      :rotation="BOARD.flatRotation"
    >
      <TresCircleGeometry :args="[piece.tokenRadius * BOARD.token.portrait, 32]" />
      <TresMeshBasicMaterial
        :map="portraitTextureOf(piece.token)"
        :transparent="true"
        :depth-write="false"
        :tone-mapped="false"
      />
    </TresMesh>

    <BoardHeart
      v-if="hpBadges"
      :piece="piece"
      :hp-texture-of="hpTextureOf"
      @object-click="onClick"
      @object-hover="onHover"
      @object-leave="onLeave"
    />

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
  </TresGroup>
</template>

<script setup>
import { DoubleSide } from 'three';
import BoardHeart from '~/components/board/BoardHeart.vue';
import { BOARD } from '~/constants/board.js';

defineProps({
  piece: { type: Object, required: true },
  hpBadges: { type: Boolean, default: false },
  portraitTextureOf: { type: Function, required: true },
  hpTextureOf: { type: Function, required: true },
});

const emit = defineEmits(['object-click', 'object-hover', 'object-leave']);
const onClick = event => emit('object-click', event);
const onHover = event => emit('object-hover', event);
const onLeave = event => emit('object-leave', event);
</script>
