<template>
  <div
    data-status-plaque
    class="text-12 border-line/70 bg-app/80 text-ink rounded-4 backdrop-blur-6 flex items-center gap-3 border-2 px-10 py-4 tracking-[0.04em] uppercase lining-nums"
  >
    <span v-if="props.stage" data-status-stage class="text-dim">{{ props.stage }}</span>

    <span v-if="props.stage && counterText" class="text-ink font-bold">·</span>

    <span v-if="counterText" data-status-counter class="font-semibold text-white">
      {{ counterText }}
    </span>
  </div>
</template>

<script setup>
// Плашка состояния: счётчик и раунд/фаза
const props = defineProps({
  counter: { type: [String, Number], default: '' },
  stage: { type: String, default: '' },
});

const counterText = computed(() =>
  props.counter === '' || props.counter == null ? '' : String(props.counter),
);
</script>
