<template>
  <v-group :config="groupConfig">
    <v-circle
      v-for="(pulse, index) in config.pulses ?? []"
      :key="`pulse-${index}`"
      :config="pulse"
    />
    <v-ellipse :config="config.shadow" />
    <v-circle :config="config.halo" />
    <v-circle :config="config.body" />
    <v-circle :config="config.rimShade" />
    <v-circle :config="config.shine" />
    <v-circle :config="config.face" />
    <v-circle :config="config.faceEdge" />

    <v-group v-if="config.avatar" :config="{ clipFunc: config.avatar.clipFunc, listening: false }">
      <v-image :config="config.avatar.image" />
    </v-group>
    <v-text v-else :config="config.label" />

    <HealthHeart v-if="config.heart" :heart="config.heart" />

    <StatusBadge
      v-for="badge in config.badges"
      :key="`s-${badge.id}`"
      :badge="badge"
      @hover="hoverStatus"
      @leave="clearStatus"
    />
  </v-group>
</template>

<script setup>
// Фишка героя на доске
import { useBoardMapContext } from '~/composables/ui/useBoardMapContext.js';
import HealthHeart from '~/components/molecules/game/board/HealthHeart.vue';
import StatusBadge from '~/components/molecules/game/board/StatusBadge.vue';

const props = defineProps({
  token: { type: Object, required: true },
});

const board = useBoardMapContext();
const config = computed(() => board.tokenConfigsOf(props.token));

const hover = () => board.hoverFighter(props.token);
const leave = () => board.clearHoveredFighter();
const hoverStatus = badge => board.hoverStatus(badge);
const clearStatus = () => board.clearHoveredStatus();

const groupConfig = computed(() => ({
  x: Number(props.token.x) || 0,
  y: Number(props.token.y) || 0,
  listening: true,
  cellName: 'fighter',
  fighterId: props.token.fighter.id,
  ownerId: props.token.playerId,
  // Наведение живёт в config, а не в `@mouseenter`: группа vue-konva рисует фрагмент, и Vue не может
  // унаследовать такой слушатель — на каждую фишку в консоли висело «Extraneous non-emits event listeners».
  onMouseenter: hover,
  onMouseleave: leave,
}));
</script>
