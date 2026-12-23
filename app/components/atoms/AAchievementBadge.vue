<template>
  <span v-bind="restAttrs" :class="rootClass">
    <span :class="styles.achievementBadge_body">
      <slot />
    </span>
  </span>
</template>

<script setup>
// Бейдж достижения
import { useUI } from '~/composables/ui/useUI';
import { cn } from '~/ui/cn.js';

defineOptions({ inheritAttrs: false });

const props = defineProps({
  preset: { type: String, default: 'achievementBadge' },
  ui: { type: Object, default: () => ({}) },
});

const attrs = useAttrs();
const { styles } = useUI(
  () => props.preset,
  () => props.ui,
);

const rootClass = computed(() => cn(styles.value.achievementBadge_frame, attrs.class));

const restAttrs = computed(() => {
  const { class: className, ...rest } = attrs;
  return rest;
});
</script>
