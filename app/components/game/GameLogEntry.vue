<template>
  <template v-if="entry.kind === 'round'">
    <div :class="showRoundDivider ? 'pt-10 pb-4' : null">
      <div
        v-if="showRoundDivider"
        class="hint-divider hint-divider--silver mb-8"
        aria-hidden="true"
      />
      <div class="text-14 text-gold-light font-semibold tracking-[0.04em]">{{ entry.text }}</div>
    </div>
  </template>
  <template v-else-if="entry.kind === 'turn'">
    <div class="text-14 text-ink font-semibold">{{ entry.text }}</div>
  </template>
  <div v-else class="flex items-start gap-6">
    <span
      v-if="entry.action != null"
      class="text-14 text-dim w-18 shrink-0 pt-1 text-left tabular-nums"
    >{{ entry.action }}.</span>
    <template v-if="entry.kind === 'battle'">
      <div class="flex min-w-0 flex-1 flex-col gap-4">
        <GameLogRow v-for="(row, index) in visibleRows" :key="index" :row="row" :battle="true" />
      </div>
    </template>
    <template v-else>
      <MoveIcon v-if="entry.kind === 'move'" class="mt-1 size-16 shrink-0 text-gold-light" />
      <Icon
        v-else
        :name="entryIcon"
        :class="['mt-1 size-16 shrink-0', entryIconTone]"
        aria-hidden="true"
      />
      <div class="flex min-w-0 flex-1 flex-col gap-4">
        <span v-if="entry.text" class="text-15 text-white min-w-0 leading-[1.2]">{{ entry.text }}</span>
        <GameLogRow
          v-for="(row, index) in visibleRows"
          :key="index"
          :row="row"
          :effect="entry.kind === 'effect'"
        />
      </div>
    </template>
  </div>
</template>

<script setup>
import GameLogRow from '~/components/game/GameLogRow.vue';
import { CARD_TYPES } from '~/constants/cards.js';
import MoveIcon from '~/svg/game/move.svg';

const props = defineProps({
  entry: { type: Object, required: true },
  showRoundDivider: { type: Boolean, default: false },
});

const visibleRows = computed(() =>
  (props.entry.rows ?? []).filter(row => row.type !== 'divider'),
);
const entryIcon = computed(() => props.entry.icon || CARD_TYPES.effect.icon);
const entryIconTone = computed(() =>
  props.entry.icon ? 'text-gold-light' : CARD_TYPES.effect.tone,
);
</script>
