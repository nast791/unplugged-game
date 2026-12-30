<template>
  <ATooltip :text="props.hint" :disabled="!props.hint" side="bottom">
    <div :class="styles.flag_wrap" role="img" :aria-label="`${props.label}: ${props.value}`">
      <span :class="styles.flag_shadow" aria-hidden="true" />

      <div :class="styles.flag_frame">
        <div :class="styles.flag_body">
          <span :class="styles.flag_sheen" aria-hidden="true" />
          <span :class="styles.flag_top_shadow" aria-hidden="true" />

          <Icon :name="props.icon" :class="styles.icon" aria-hidden="true" />
          <span :class="[styles.value, tone]">{{ props.value }}</span>
        </div>
      </div>
    </div>
  </ATooltip>
</template>

<script setup>
// Флажок карточки героя — лимиты
import ATooltip from '~/components/atoms/ATooltip.vue';
import { useUI } from '~/composables/ui/useUI';

const props = defineProps({
  icon: { type: String, required: true },
  label: { type: String, required: true },
  value: { type: Number, required: true },
  base: { type: Number, required: true },
  changed: { type: Boolean, default: false },
  /** Текст подсказки из `TOOLTIPS.heroFlag`; пустая строка — подсказки нет. */
  hint: { type: String, default: '' },
});

const { styles } = useUI('heroFlag');

const tone = computed(() => {
  if (!props.changed) return '';
  return props.value < props.base ? styles.value_down : styles.value_up;
});
</script>
