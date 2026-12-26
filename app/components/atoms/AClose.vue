<template>
  <button
    type="button"
    :class="styles.close_root"
    :aria-label="props.label"
    @click="emit('click', $event)"
  >
    <Icon :name="props.icon" :class="styles.close_icon" aria-hidden="true" />
  </button>
</template>

<script setup>
// Крестик закрытия: один на все модалки — квадрат с подложкой при наведении
import { useUI } from '~/composables/ui/useUI';

const props = defineProps({
  label: { type: String, default: 'Закрыть' },
  icon: { type: String, default: 'lucide:x' },
  preset: { type: String, default: 'close' },
  ui: { type: Object, default: () => ({}) },
});

const emit = defineEmits(['click']);

const { styles } = useUI(
  () => props.preset,
  () => props.ui,
);
</script>
