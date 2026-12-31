<template>
  <svg class="pointer-events-none absolute size-0" aria-hidden="true">
    <filter
      :id="props.id"
      x="-10%"
      y="-10%"
      width="120%"
      height="120%"
      color-interpolation-filters="sRGB"
    >
      <feTurbulence
        type="fractalNoise"
        baseFrequency="0.35"
        numOctaves="2"
        seed="7"
        result="noise"
      />
      <feColorMatrix
        in="noise"
        type="matrix"
        values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0"
        result="grain"
      />
      <feComponentTransfer in="grain" result="mask">
        <feFuncA type="linear" :slope="props.slope" :intercept="props.intercept" />
      </feComponentTransfer>
      <feComposite in="SourceGraphic" in2="mask" operator="in" />
    </filter>
  </svg>
</template>

<script setup>
// Зернистый фильтр растворения карты
const props = defineProps({
  id: { type: String, required: true },
  slope: { type: Number, default: 12 },
  intercept: { type: Number, default: 1 },
});
</script>
