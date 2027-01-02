<template>
  <div class="relative w-full shrink-0" data-card-art>
    <div
      class="grid transition-[grid-template-rows] ease-out"
      :class="props.collapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'"
    >
      <div class="min-h-0 overflow-hidden">
        <div class="relative aspect-[4/3] w-full">
          <div class="bg-surface-2 absolute inset-0 overflow-hidden" :style="placeholderStyle">
            <APicture
              v-if="card.art"
              :src="card.art"
              provider="none"
              :alt="card.title"
              class="size-full"
              :ui="{ picture_img: 'object-contain' }"
            />
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="!props.collapsed"
      class="rounded-br-6 absolute top-0 left-0 z-20 flex w-38 flex-col items-center gap-2 p-4"
      :class="type.plate"
      data-card-plate
    >
      <div class="flex h-54 w-full shrink-0 flex-col items-center justify-center gap-2">
        <ATooltip :text="TOOLTIPS.card.type({ label: type.label })">
          <Icon
            v-if="type.icon"
            :name="type.icon"
            class="size-22! shrink-0 text-white"
            aria-hidden="true"
          /><span v-else data-icon-missing :data-card="JSON.stringify(card.type)"></span>
        </ATooltip>

        <span
          v-if="shownValue != null"
          class="text-22 font-medium lining-nums"
          :class="props.valueChanged ? 'text-gold-pale' : 'text-white'"
        >
          {{ shownValue }}
        </span>
      </div>

      <ATooltip v-for="mark in tagMarks" :key="mark.tag" :text="mark.tooltip()">
        <span class="text-white" :data-card-tag="mark.tag" aria-hidden="true">
          <Icon :name="mark.icon" class="size-22!" />
        </span>
      </ATooltip>
    </div>

    <ATooltip
      v-if="card.bonus && !props.collapsed"
      :text="TOOLTIPS.card.bonus({ bonus: card.bonus })"
    >
      <span
        class="rounded-2 absolute right-8 -bottom-14 z-10 flex size-24 rotate-45 items-center justify-center border-2 border-[#181b22] bg-white"
      >
        <span class="text-16 text-app -rotate-45 font-semibold lining-nums">
          {{ card.bonus }}
        </span>
      </span>
    </ATooltip>

    <ATooltip v-if="props.disabled && !props.collapsed" :text="TOOLTIPS.card.locked()">
      <span class="absolute bottom-8 left-8 z-30 text-white/80" aria-hidden="true">
        <Icon name="lucide:lock" class="size-18!" />
      </span>
    </ATooltip>

    <ATooltip v-else-if="props.boost && !props.collapsed" :text="TOOLTIPS.card.boost()">
      <span class="absolute bottom-8 left-8 z-30 text-white/80" aria-hidden="true">
        <component :is="MoveIcon" class="size-18!" />
      </span>
    </ATooltip>
  </div>
</template>

<script setup>
// Арт карты с плашкой значений
import APicture from '~/components/atoms/APicture.vue';
import ATooltip from '~/components/atoms/ATooltip.vue';
import MoveIcon from '~/svg/game/move.svg';
import { HEX_PLATE_GRADIENT } from '#shared/constants/tuning.js';
import { cardTagMarks, cardType } from '~/constants/cards.js';
import { TOOLTIPS } from '~/constants/tooltips.js';

const props = defineProps({
  card: { type: Object, required: true },
  value: { type: Number, default: null },
  valueChanged: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  boost: { type: Boolean, default: false },
  collapsed: { type: Boolean, default: false },
});

// Заглушка арта — та же подложка, что у гекса героя: общий градиент из `HEX_PLATE_GRADIENT`
const placeholderStyle = computed(() =>
  props.card.art ? null : { background: HEX_PLATE_GRADIENT },
);

const type = computed(() => cardType(props.card.type));
const tagMarks = computed(() => cardTagMarks(props.card.tags));
const shownValue = computed(() =>
  props.value == null ? (props.card.value ?? null) : Number(props.value),
);
</script>
