<template>
  <ul class="flex flex-col gap-2">
    <li v-for="option in props.options" :key="option.id">
      <span
        class="text-13 leading-1.1 flex gap-4"
        :class="props.tone === 'card' ? 'text-white/75' : 'text-dim'"
      >
        <span aria-hidden="true">•</span>
        <span>{{ option.text }}</span>
      </span>
    </li>
  </ul>
</template>

<script setup>
// Варианты свойства карты
const props = defineProps({
  options: { type: Array, default: () => [] },
  tone: { type: String, default: 'card' },
});
</script>
