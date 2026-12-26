<template>
  <SelectRoot v-model="model" v-model:open="isOpen" :disabled="props.disabled" :name="props.name">
    <SelectTrigger :class="styles.select_trigger" :aria-label="props.ariaLabel || undefined">
      <slot name="trigger">
        <SelectValue :class="styles.select_value" :placeholder="props.placeholder" />
        <SelectIcon :class="styles.select_icon_wrapper">
          <Icon name="lucide:chevron-down" :class="styles.select_icon" aria-hidden="true" />
        </SelectIcon>
      </slot>
    </SelectTrigger>

    <SelectPortal>
      <SelectContent :class="styles.select_content" position="popper" :side-offset="6">
        <AScroll :ui="styles">
          <SelectViewport :class="styles.select_viewport">
            <slot>
              <template v-for="option in props.options" :key="option.value">
                <SelectSeparator v-if="option.separator" :class="styles.select_separator" />
                <SelectItem
                  v-else
                  :class="styles.select_item"
                  :value="option.value"
                  :disabled="option.disabled"
                >
                  <SelectItemText>{{ option.label }}</SelectItemText>
                  <SelectItemIndicator :class="styles.select_item_indicator">
                    <Icon
                      name="lucide:check"
                      :class="styles.select_item_indicator_icon"
                      aria-hidden="true"
                    />
                  </SelectItemIndicator>
                </SelectItem>
              </template>
            </slot>
          </SelectViewport>
        </AScroll>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>

<script setup>
import {
  SelectContent,
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  SelectViewport,
} from 'reka-ui';
import AScroll from '~/components/atoms/AScroll.vue';
import { useUI } from '~/composables/ui/useUI';

const props = defineProps({
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: '' },
  name: { type: String, default: '' },
  ariaLabel: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
  preset: { type: String, default: 'select' },
  ui: { type: Object, default: () => ({}) },
});

const model = defineModel({ default: undefined });

const isOpen = ref(false);

const { styles } = useUI(
  () => props.preset,
  () => props.ui,
);

defineExpose({
  open: () => {
    if (!props.disabled) isOpen.value = true;
  },
  close: () => {
    isOpen.value = false;
  },
});
</script>
