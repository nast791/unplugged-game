<template>
  <div
    v-if="props.visible"
    class="text-13 rounded-4 pointer-events-auto border-2 px-10 py-4 lining-nums"
    :class="
      props.expired ? 'border-danger bg-app/80 text-danger' : 'border-line/70 bg-app/80 text-ink'
    "
    role="timer"
    aria-live="off"
  >
    {{ props.text }}
  </div>
</template>

<script setup>
// Плашка лимита времени: остаток на действие или на всю расстановку
const props = defineProps({
  visible: { type: Boolean, default: false },
  expired: { type: Boolean, default: false },
  text: { type: String, default: '' },
});
</script>
