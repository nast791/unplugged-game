<template>
  <div
    class="rounded-6 border-line/80 bg-surface/90 backdrop-blur-20 pointer-events-auto flex items-center border-2 px-6 py-4 shadow-[0_6px_20px_rgba(0,0,0,0.5)]"
    :style="roleStyle"
  >
    <ATooltip :text="TOOLTIPS.rail.hand({ count: hand, limit })">
      <button
        type="button"
        class="text-16 text-ink hover:bg-surface-2 rounded-6 disabled:text-dim flex items-center gap-3 px-6 py-4 font-medium transition-colors disabled:cursor-not-allowed"
        :disabled="handDisabled"
        data-piles-zone="hand"
        @click="emit('open', 'hand')"
      >
        <Icon name="lucide:hand" class="size-18! shrink-0" aria-hidden="true" />
        <div>
          <span class="lining-nums">{{ hand }}</span
          ><span class="lining-nums" :class="limitModified && 'text-brick'">/{{ limit }}</span>
        </div>
      </button>
    </ATooltip>

    <ATooltip :text="TOOLTIPS.rail.deck({ count: deck })">
      <button
        type="button"
        class="text-16 text-ink hover:bg-surface-2 rounded-6 disabled:text-dim flex items-center gap-3 px-6 py-4 font-medium transition-colors disabled:cursor-not-allowed"
        :disabled="deckDisabled"
        data-piles-zone="deck"
        @click="emit('open', 'deck')"
      >
        <Icon name="lucide:layers" class="size-18! shrink-0" aria-hidden="true" />
        <span class="lining-nums" :class="deck === 0 && 'text-brick'">{{ deck }}</span>
      </button>
    </ATooltip>

    <ATooltip :text="TOOLTIPS.rail.discard({ count: discard, destroyed })">
      <button
        type="button"
        class="text-16 text-ink hover:bg-surface-2 rounded-6 disabled:text-dim flex items-center gap-3 px-6 py-4 font-medium transition-colors disabled:cursor-not-allowed"
        :disabled="discardDisabled"
        data-piles-zone="discard"
        @click="emit('open', 'discard')"
      >
        <Icon name="lucide:trash-2" class="size-18! shrink-0" aria-hidden="true" />
        <span class="lining-nums">{{ discard }}</span>
      </button>
    </ATooltip>
  </div>
</template>

<script setup>
// Панель карт героя над гексом
import ATooltip from '~/components/atoms/ATooltip.vue';
import { frameGlow } from '~/constants/frames.js';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { BATTLE_ROLE_COLORS } from '#shared/constants/tuning.js';

const props = defineProps({
  player: { type: Object, required: true },
  battleRole: { type: String, default: '' },
});

const emit = defineEmits(['open']);

const roleStyle = computed(() => {
  const color = BATTLE_ROLE_COLORS[props.battleRole];
  if (!color) return null;
  return {
    borderColor: color,
    boxShadow: frameGlow({ tone: color, alphas: [85, 65, 40] }),
  };
});

const countOf = zone => Number(props.player?.[`${zone}Count`] ?? props.player?.[zone]?.length ?? 0);

const hand = computed(() => countOf('hand'));
const deck = computed(() => countOf('deck'));
const discard = computed(() => countOf('discard'));
const destroyed = computed(() => countOf('destroyed'));

// Лимит руки — поле пака героя (`limitHand`, приходит в состоянии игрока): эффект может перебить его
// через `player.handLimit`, и тогда показанный лимит красный — игрок сразу видит, что перебор раньше.
const baseLimit = computed(() => Number(props.player?.limitHand) || 0);
const limit = computed(() => Number(props.player?.handLimit) || baseLimit.value);
const limitModified = computed(() => limit.value !== baseLimit.value);

const handDisabled = computed(() => !(props.player?.hand?.length ?? 0));
const deckDisabled = computed(() => props.player?.deckVisible !== true);
const discardDisabled = computed(() => discard.value + destroyed.value <= 0);
</script>
