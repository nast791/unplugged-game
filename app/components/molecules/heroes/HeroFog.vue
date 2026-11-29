<template>
  <div class="pointer-events-none absolute inset-0 z-15" aria-hidden="true">
    <div
      class="absolute inset-x-0 top-0 h-240 transition-opacity"
      :class="props.top ? 'opacity-100' : 'opacity-0'"
      :style="TOP_FOG"
    />

    <div
      class="absolute inset-x-0 bottom-0 h-280 transition-opacity"
      :class="props.bottom ? 'opacity-100' : 'opacity-0'"
      :style="BOTTOM_FOG"
    >
      <div class="bg-violet/15 blur-40 absolute -bottom-20 left-[10%] h-200 w-[45%] rounded-full" />
      <div class="bg-gray/20 blur-40 absolute right-[10%] -bottom-20 h-220 w-[45%] rounded-full" />
    </div>
  </div>
</template>

<script setup>
// Туман сетки гексов
const props = defineProps({
  top: { type: Boolean, default: false },
  bottom: { type: Boolean, default: false },
});

const TOP_FOG = {
  background:
    'radial-gradient(ellipse 90% 120% at 50% 0%, color-mix(in srgb, var(--color-app) 92%, transparent), color-mix(in srgb, var(--color-app) 45%, transparent) 45%, transparent 78%)',
};

const BOTTOM_FOG = {
  background:
    'radial-gradient(ellipse 80% 120% at 50% 100%, color-mix(in srgb, var(--color-violet) 26%, transparent), color-mix(in srgb, var(--color-gray) 18%, transparent) 45%, transparent 78%)',
};
</script>
