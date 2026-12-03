<template>
  <v-label v-if="tipOf" :config="tipOf.anchor">
    <v-tag :config="tipOf.tag" />
    <v-text :config="tipOf.text" />
  </v-label>
</template>

<script setup>
// Подсказка над доской
import { useBoardMapContext } from '~/composables/ui/useBoardMapContext.js';

const { tipOf } = useBoardMapContext();
</script>
