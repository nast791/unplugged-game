<template>
  <div
    v-if="text"
    class="rounded-6 text-14 pointer-events-none absolute z-20 max-w-300 border border-white/15 bg-[#15151a]/95 px-9 py-6 leading-[1.35] whitespace-pre-line text-[#f5f5f7] shadow-lg"
    :style="{ left: `${point.x + 16}px`, top: `${point.y + 16}px` }"
  >
    {{ text }}
  </div>
</template>

<script setup>
// Подсказка
defineProps({
  text: { type: String, default: '' },
  point: { type: Object, required: true },
});
</script>
