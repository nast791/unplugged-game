<template>
  <ATooltip :text="props.text" :delay-duration="100">
    <button
      type="button"
      class="text-dim hover:text-ink inline-flex shrink-0 cursor-help transition-colors"
      :aria-label="props.label || 'Подсказка'"
    >
      <Icon name="lucide:circle-help" class="size-18" aria-hidden="true" />
    </button>
  </ATooltip>
</template>

<script setup>
import ATooltip from '~/components/atoms/ATooltip.vue';

const props = defineProps({
  text: { type: String, required: true },
  label: { type: String, default: '' },
});
</script>
