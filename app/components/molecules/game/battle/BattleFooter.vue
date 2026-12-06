<template>
  <footer
    class="flex shrink-0 items-center justify-between gap-12 border-t-2 border-white/10 px-12 py-15"
    :class="props.finished ? 'min-h-46' : 'min-h-46 justify-end'"
    :data-battle-done="props.finished ? '' : undefined"
    :data-battle-ok="!props.finished && props.actionVisible ? '' : undefined"
  >
    <div v-if="props.finished" class="flex min-w-0 flex-col gap-2 self-start">
      <template v-for="side in props.result?.sides ?? []" :key="side.key">
        <span
          v-if="side.damage > 0"
          data-battle-result
          class="text-13 text-brick font-semibold lining-nums"
        >
          {{ side.name }}: урон {{ side.damage }}
        </span>
      </template>
    </div>

    <AButton
      v-if="props.actionVisible"
      :data-battle-close="props.finished ? '' : undefined"
      variant="battle"
      :disabled="props.actionDisabled"
      class="battle-action h-46 px-28 py-0"
      @click="emit('action')"
    >
      {{ props.actionLabel }}
    </AButton>
  </footer>
</template>

<script setup>
// Подвал окна битвы
import AButton from '~/components/atoms/AButton.vue';

const props = defineProps({
  finished: { type: Boolean, default: false },
  result: { type: Object, default: null },
  actionVisible: { type: Boolean, default: false },
  actionLabel: { type: String, default: '' },
  actionDisabled: { type: Boolean, default: false },
});

const emit = defineEmits(['action']);
</script>
