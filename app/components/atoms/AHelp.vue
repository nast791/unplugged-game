<template>
  <ATooltip :text="props.text" :delay-duration="100" :ui="styles">
    <button
      type="button"
      :class="styles.help_root"
      :aria-label="props.label || 'Подсказка'"
    >
      <Icon name="lucide:circle-help" :class="styles.help_icon" aria-hidden="true" />
    </button>
  </ATooltip>
</template>

<script setup>
// Кнопка-подсказка
import ATooltip from '~/components/atoms/ATooltip.vue';
import { useUI } from '~/composables/ui/useUI';

const props = defineProps({
  text: { type: String, required: true },
  label: { type: String, default: '' },
  preset: { type: String, default: 'help' },
  ui: { type: Object, default: () => ({}) },
});

const { styles } = useUI(
  () => props.preset,
  () => props.ui,
);
</script>
