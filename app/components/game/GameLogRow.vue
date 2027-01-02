<template>
  <div v-if="row.type === 'divider'" class="hint-divider my-2" />
  <div
    v-else-if="row.type === 'move'"
    :class="effect ? '' : 'flex items-start gap-8'"
  >
    <MoveIcon v-if="!effect" class="mt-1 size-16 shrink-0 text-gold-light" />
    <span class="text-15 text-white min-w-0 leading-[1.2]">
      <span v-if="row.label" class="text-gold-light">{{ row.label }}</span>{{ row.text }}
    </span>
  </div>
  <template
    v-else-if="(effect || battle) && (row.type === 'damage' || row.type === 'heal')"
  >
    <span
      class="text-15 leading-[1.2]"
      :class="row.type === 'heal' ? 'text-info' : 'text-gold-light'"
    >{{ row.text }}</span>
  </template>
  <div v-else-if="row.type === 'result'" class="text-15 text-cream leading-[1.2]">
    <span class="text-gold-light">Результат: </span>{{ row.text }}
  </div>
  <span v-else-if="row.type === 'text'" class="text-15 text-white leading-[1.2]">
    <span v-if="row.label" class="text-gold-light">{{ row.label }}</span>{{ row.text }}
  </span>
  <BattleHintLine v-else :line="hintLine" />
</template>

<script setup>
import BattleHintLine from '~/components/game/BattleHintLine.vue';
import { CARD_TYPES } from '~/constants/cards.js';
import MoveIcon from '~/svg/game/move.svg';

const props = defineProps({
  row: { type: Object, required: true },
  effect: { type: Boolean, default: false },
  battle: { type: Boolean, default: false },
});

const toneClass = tone => {
  if (tone === 'brick') return 'text-brick';
  if (tone === 'success') return 'text-success';
  if (tone === 'gold') return 'text-gold-light';
  return 'text-dim';
};

const hintLine = computed(() => {
  const row = props.row;
  if (row.type === 'card') {
    const type = CARD_TYPES[row.role] ?? CARD_TYPES.effect;
    return { icon: type.icon, tone: type.tone, text: row.text, textTone: 'text-white' };
  }
  if (row.type === 'damage') {
    return { noIcon: true, text: row.text, textTone: 'text-gold-light' };
  }
  if (row.type === 'heal') {
    return { noIcon: true, text: row.text, textTone: 'text-info' };
  }
  return {
    icon: row.icon || 'lucide:circle-help',
    tone: toneClass(row.tone),
    textTone: 'text-white',
    text: row.text,
    resultParts: row.result
      ? Array.isArray(row.resultParts) && row.resultParts.length
        ? row.resultParts
        : [{ text: row.result }]
      : [],
  };
});
</script>
