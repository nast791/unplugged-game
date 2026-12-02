<template>
  <v-group :config="groupConfig">
    <v-circle :config="props.cell.hit" />
    <v-circle :config="props.cell.circle" />

    <v-wedge v-for="(sector, index) in props.cell.sectors" :key="`w-${index}`" :config="sector" />

    <template v-for="(pattern, index) in props.cell.patterns" :key="`p-${index}`">
      <v-group :config="{ clipFunc: pattern.clipFunc, listening: false }">
        <v-image v-if="pattern.tile?.image" :config="pattern.tile" />
        <v-rect v-else-if="pattern.tile" :config="pattern.tile" />
      </v-group>
    </template>

    <v-arc :config="props.cell.rim" />

    <v-line v-for="(divider, index) in props.cell.dividers" :key="`d-${index}`" :config="divider" />
    <v-circle v-if="props.cell.outline" :config="props.cell.outline" />

    <v-arc v-for="(mark, index) in props.cell.marks" :key="`t-${index}`" :config="mark" />
  </v-group>
</template>

<script setup>
// Клетка поля на канве
const props = defineProps({
  cell: { type: Object, required: true },
});

const groupConfig = computed(() => ({
  x: props.cell.x,
  y: props.cell.y,
  listening: true,
  cellName: 'cell',
  cellId: props.cell.id,
}));
</script>
