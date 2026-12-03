<template>
  <v-group
    :config="{
      listening: true,
      onMouseenter: () => emit('hover', props.badge),
      onMouseleave: () => emit('leave'),
    }"
  >
    <v-image v-if="props.badge.image" :config="props.badge.image" />
  </v-group>
</template>

<script setup>
// Токен статуса
const props = defineProps({
  badge: { type: Object, required: true },
});

const emit = defineEmits(['hover', 'leave']);
</script>
