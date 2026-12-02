<template>
  <v-group :config="{ listening: false }">
    <v-image v-if="props.heart.image" :config="props.heart.image" />
    <v-text :config="props.heart.label" />
  </v-group>
</template>

<script setup>
// Сердце здоровья
const props = defineProps({
  heart: { type: Object, required: true },
});
</script>
