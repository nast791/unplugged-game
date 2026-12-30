<template>
  <div class="flex items-center justify-between gap-18 px-24 pt-18 pb-8">
    <div v-if="props.closable" class="order-2 flex shrink-0 items-center">
      <slot name="actions">
        <AClose :label="props.closeLabel" :disabled="props.disabled" @click="emit('close')" />
      </slot>
    </div>

    <span class="order-1 flex min-w-0 items-center gap-10">
      <h2 class="text-26 leading-none font-normal tracking-[0.12em] text-white uppercase">
        {{ title }}
      </h2>

      <AHelp v-if="props.help" :text="props.help" :label="props.helpLabel" />
    </span>
  </div>

  <div class="party-menu-divider mx-24 h-2 shrink-0" aria-hidden="true" />
</template>

<script setup>
import AClose from '~/components/atoms/AClose.vue';
import AHelp from '~/components/atoms/AHelp.vue';

const props = defineProps({
  title: { type: String, required: true },
  help: { type: String, default: '' },
  helpLabel: { type: String, default: '' },
  closeLabel: { type: String, default: 'Закрыть' },
  disabled: { type: Boolean, default: false },
  closable: { type: Boolean, default: true },
});

const emit = defineEmits(['close']);
</script>
