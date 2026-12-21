<template>
  <div class="party-menu-divider mx-16 h-2 shrink-0" aria-hidden="true" />

  <footer
    class="flex shrink-0 items-center justify-between gap-12 px-16 py-15"
    :class="props.finished ? 'min-h-46' : 'min-h-46 justify-end'"
    :data-battle-done="props.finished ? '' : undefined"
    :data-battle-ok="!props.finished && props.actionVisible ? '' : undefined"
  >
    <div v-if="props.finished" class="flex min-w-0 flex-col gap-2 self-start">
      <template v-for="side in props.result?.sides ?? []" :key="side.key">
        <span
          v-if="side.damage > 0"
          data-battle-result
          class="text-15 text-brick font-semibold lining-nums"
        >
          {{ side.name }}: урон {{ side.damage }}
        </span>
      </template>
    </div>

    <AButton
      v-if="props.actionVisible"
      :data-battle-close="props.finished ? '' : undefined"
      variant="gold"
      :disabled="props.actionDisabled"
      class="h-46 min-w-160 px-16 py-10 text-18"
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
