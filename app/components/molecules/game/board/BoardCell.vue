<template>
  <v-group :config="groupConfig">
    <v-circle :config="cell.hit" />
    <v-circle :config="cell.circle" />

    <v-wedge v-for="(sector, index) in cell.sectors" :key="`w-${index}`" :config="sector" />

    <template v-for="(pattern, index) in cell.patterns" :key="`p-${index}`">
      <v-group :config="{ clipFunc: pattern.clipFunc, listening: false }">
        <v-image v-if="pattern.tile?.image" :config="pattern.tile" />
        <v-rect v-else-if="pattern.tile" :config="pattern.tile" />
      </v-group>
    </template>

    <v-arc :config="cell.rim" />

    <v-line v-for="(divider, index) in cell.dividers" :key="`d-${index}`" :config="divider" />
    <v-circle v-if="cell.outline" :config="cell.outline" />

    <v-arc v-for="(mark, index) in cell.marks" :key="`t-${index}`" :config="mark" />
  </v-group>
</template>

<script setup>
// Клетка поля на канве
import { useBoardMapContext } from '~/composables/ui/useBoardMapContext.js';

const props = defineProps({
  node: { type: Object, required: true },
});

const board = useBoardMapContext();
const cell = computed(() => board.cellConfigsOf(props.node));

const groupConfig = computed(() => ({
  x: cell.value.x,
  y: cell.value.y,
  listening: true,
  cellName: 'cell',
  cellId: cell.value.id,
}));
</script>
