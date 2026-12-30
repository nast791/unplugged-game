<template>
  <div class="absolute top-8 left-12 z-30 flex h-26 items-center gap-12" data-card-detail-value>
    <div class="flex items-center gap-4">
      <span class="size-12 shrink-0 rounded-full" :class="type.plate" data-card-type-dot />

      <span
        v-if="shownValue != null"
        class="text-16 font-semibold lining-nums"
        :class="props.valueChanged ? 'text-gold-pale' : 'text-white'"
      >
        {{ shownValue }}
      </span>
    </div>

    <div class="flex items-center gap-4" v-if="tagMarks.length || props.disabled || props.boost">
      <ATooltip v-for="mark in tagMarks" :key="mark.tag" :text="mark.tooltip()">
        <span class="text-white" :data-card-tag="mark.tag" aria-hidden="true">
          <Icon :name="mark.icon" class="size-14!" />
        </span>
      </ATooltip>

      <ATooltip v-if="props.disabled" :text="TOOLTIPS.card.locked()">
        <span class="text-white/80" data-card-disabled aria-hidden="true">
          <Icon name="lucide:lock" class="size-14!" />
        </span>
      </ATooltip>

      <ATooltip v-else-if="props.boost" :text="TOOLTIPS.card.boost()">
        <span class="text-white/80" data-card-boost aria-hidden="true">
          <component :is="MoveIcon" class="size-14!" />
        </span>
      </ATooltip>
    </div>
  </div>
</template>

<script setup>
// Данные карты без арта
import ATooltip from '~/components/atoms/ATooltip.vue';
import MoveIcon from '~/svg/game/move.svg';
import { cardTagMarks, cardType } from '~/constants/cards.js';
import { TOOLTIPS } from '~/constants/tooltips.js';

const props = defineProps({
  card: { type: Object, required: true },
  value: { type: Number, default: null },
  valueChanged: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  boost: { type: Boolean, default: false },
});

const type = computed(() => cardType(props.card.type));
const tagMarks = computed(() => cardTagMarks(props.card.tags));
const shownValue = computed(() =>
  props.value == null ? (props.card.value ?? null) : Number(props.value),
);
</script>
