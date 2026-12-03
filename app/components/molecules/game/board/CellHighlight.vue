<template>
  <v-group v-if="highlight" :config="groupConfig">
    <v-circle v-if="highlight.glow" :config="highlight.glow" />
    <v-circle v-if="highlight.ring" :config="highlight.ring" />
    <v-circle v-if="highlight.pulse" :config="highlight.pulse" />
  </v-group>
</template>

<script setup>
// Подсветка клетки поля
import { useBoardMapContext } from '~/composables/ui/useBoardMapContext.js';

const props = defineProps({
  node: { type: Object, required: true },
});

const board = useBoardMapContext();
const highlight = computed(() => board.highlightOf(props.node));

const groupConfig = computed(() => ({
  x: Number(props.node.x) || 0,
  y: Number(props.node.y) || 0,
  listening: false,
}));
</script>
