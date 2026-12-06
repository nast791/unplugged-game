<template>
  <ul class="flex flex-col gap-2">
    <li v-for="option in props.options" :key="option.id">
      <span
        class="text-13 leading-1.1 flex gap-4"
        :class="TONE_BY_PRESET[props.tone] ?? 'text-dim'"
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

// Тон совпадает с тонами `CardText`: на карте — приглушённый белый, на странице — dim, в белой
// подсказке битвы — светлый белый
const TONE_BY_PRESET = {
  'card': 'text-white/75',
  'page-bright': 'text-white/85',
};
</script>
