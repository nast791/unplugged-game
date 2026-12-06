<template>
  <span :class="styles.hexagon">
    <span :class="styles.hexagon_frame" :style="props.frameStyle" aria-hidden="true" />
    <span :class="styles.hexagon_body"><slot /></span>
  </span>
</template>

<script setup>
import { useUI } from '~/composables/ui/useUI';

const props = defineProps({
  preset: { type: String, default: 'hexagon' },
  ui: { type: Object, default: () => ({}) },
  // заливка рамки: гексу бойца в битве тон приходит градиентом из `FRAME_TONES`, а не классом
  frameStyle: { type: Object, default: null },
});

const { styles } = useUI(
  () => props.preset,
  () => props.ui,
);
</script>
