<template>
  <v-group v-if="marker" :config="{ listening: false, name: 'start-marker' }">
    <v-circle :config="marker.disc" />
    <v-text :config="marker.label" />
  </v-group>
</template>

<script setup>
// Стартовый маркер места
import { useBoardMapContext } from '~/composables/ui/useBoardMapContext.js';

const props = defineProps({
  node: { type: Object, required: true },
});

const board = useBoardMapContext();
const marker = computed(() => board.startMarkerOf(props.node));
</script>
