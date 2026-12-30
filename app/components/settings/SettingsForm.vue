<template>
  <div class="flex flex-col gap-16">
    <div
      v-for="field in props.fields"
      :key="field.key"
      :class="field.stack ? 'flex flex-col gap-8' : 'flex items-center justify-between gap-16'"
    >
      <span class="text-17 text-ink flex min-w-0 items-center gap-6">
        {{ field.label }}
        <AHelp v-if="field.help" :text="field.help" :label="field.helpLabel" />
      </span>

      <div :class="field.wrap">
        <component
          :is="field.kind"
          :ref="element => setControlRef(field.key, element)"
          v-bind="field.props"
          :ui="{
            select_trigger: 'text-17',
            select_item: 'text-17',
            input_element: 'text-17',
          }"
          :model-value="field.value"
          @update:model-value="value => setField(field, value)"
        >
          <template v-if="field.action" #next>
            <ATooltip :text="field.action.tooltip || field.action.label">
              <AButton
                icon
                variant="ghost"
                class="px-4 py-4"
                :aria-label="field.action.label"
                @click="runAction(field)"
              >
                <Icon :name="field.action.icon" class="size-16" aria-hidden="true" />
              </AButton>
            </ATooltip>
          </template>
        </component>
      </div>
    </div>
  </div>
</template>

<script setup>
// Форма настроек
import AButton from '~/components/atoms/AButton.vue';
import AHelp from '~/components/atoms/AHelp.vue';
import ATooltip from '~/components/atoms/ATooltip.vue';

const props = defineProps({
  /** Поля формы: `{ key, kind, label, value, help?, helpLabel?, wrap?, props?, action? }`. */
  fields: { type: Array, default: () => [] },
});

const emit = defineEmits(['update:field', 'action']);

const controls = new Map();

const setField = (field, value) => {
  emit('update:field', field.key, value);
};

const setControlRef = (key, element) => {
  if (element) controls.set(key, element);
  else controls.delete(key);
};

const runAction = field => {
  emit('action', field.key);
  nextTick(() => controls.get(field.key)?.focus?.());
};
</script>
