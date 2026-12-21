<template>
  <header
    class="flex shrink-0 cursor-grab flex-col"
    :class="props.dragging && 'cursor-grabbing'"
    :data-battle-mini="props.compact ? '' : undefined"
    :role="props.compact ? 'button' : undefined"
    :aria-label="props.compact ? TOOLTIPS.battle.expand() : undefined"
    @click="props.compact && emit('expand')"
    @keydown.enter="props.compact && emit('expand')"
    @keydown.space.prevent="props.compact && emit('expand')"
  >
    <div class="flex items-center gap-12 px-16" :class="props.compact ? 'py-10' : 'py-15'">
      <Icon name="lucide:swords" class="text-gold-soft size-24 shrink-0" aria-hidden="true" />
      <span
        class="text-cream font-normal tracking-[0.12em] uppercase"
        :class="props.compact ? 'text-16' : 'text-26 leading-none'"
      >
        Битва
      </span>
      <span class="bg-cream -mx-4 size-5 shrink-0 rounded-full" aria-hidden="true" />
      <span class="text-16 text-cream min-w-0 truncate">{{ props.stage }}</span>

      <template v-if="props.compact">
        <span v-if="props.numbers" class="text-16 text-cream lining-nums">
          {{ props.numbers.attack }} :
          <span class="text-info">{{ props.numbers.defense }}</span>
        </span>
        <Icon name="lucide:chevron-up" class="text-dim ml-auto size-18 shrink-0" aria-hidden="true" />
      </template>

      <div v-else class="ml-auto flex shrink-0 items-center gap-8">
        <button
          v-if="props.replayActive"
          type="button"
          data-battle-skip
          class="text-15 text-cream hover:text-white"
          @click.stop="emit('skip')"
        >
          Пропустить
        </button>

        <ATooltip :text="TOOLTIPS.battle.minimize()">
          <button
            type="button"
            class="text-dim -m-4 p-4 hover:text-white"
            :aria-label="TOOLTIPS.battle.minimize()"
            @click.stop="emit('collapse')"
          >
            <Icon name="lucide:minus" class="size-18" aria-hidden="true" />
          </button>
        </ATooltip>
      </div>
    </div>

    <div v-if="!props.compact" class="party-menu-divider mx-16 h-2 shrink-0" aria-hidden="true" />
  </header>
</template>

<script setup>
// Шапка окна битвы; в свёрнутом виде окно показывает её же, но сжатой в полосу
import ATooltip from '~/components/atoms/ATooltip.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';

const props = defineProps({
  stage: { type: String, default: '' },
  numbers: { type: Object, default: null },
  replayActive: { type: Boolean, default: false },
  dragging: { type: Boolean, default: false },
  // сжатая полоса свёрнутого окна: без кнопок, с числами и стрелкой «развернуть»
  compact: { type: Boolean, default: false },
});

const emit = defineEmits(['skip', 'collapse', 'expand']);
</script>
