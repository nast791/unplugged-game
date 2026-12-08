<template>
  <section
    v-if="orderedHand.length"
    class="pointer-events-none fixed right-0 z-20 flex items-end justify-end"
    :style="{ bottom: `calc(var(--spacing) * -${SINK})` }"
  >
    <div class="pointer-events-auto flex items-end pr-10">
      <div
        v-for="(card, index) in orderedHand"
        :key="cardKeyOf(card)"
        ref="cardEls"
        class="cursor-pointer"
        :data-hand-slot="cardKeyOf(card)"
        :style="slotStyle(card, index)"
        @mouseenter="raise(card)"
        @mouseleave="lower(card)"
      >
        <div
          class="transition-transform duration-200"
          :class="raised(card) ? '-translate-y-140' : null"
        >
          <ATooltip :text="TOOLTIPS.hand.card()">
            <Card
              data-hand-card
              :data-card-key="cardKeyOf(card)"
              :card="card"
              :disabled="isDisabled(card)"
              :boost="isBoosted(card)"
              @click="handClick(card)"
              @contextmenu.prevent="openDetail(card)"
            />
          </ATooltip>
        </div>
      </div>
    </div>

    <CardZoom
      v-if="detail"
      :card="detail"
      :count="orderedHand.length"
      :playable="detailPlayable"
      :single="singleCard"
      @close="closeDetail"
      @step="step"
      @play="playDetail"
    />
  </section>
</template>

<script setup>
// Рука с картами
import { cardBonus } from '#shared/helpers/cards.js';
import ATooltip from '~/components/atoms/ATooltip.vue';
import Card from '~/components/molecules/game/cards/Card.vue';
import CardZoom from '~/components/molecules/game/cards/CardZoom.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { sortHandCards } from '~/composables/game/useGameHelpers.js';
import { useGameSession } from '~/composables/game/useGameSession.js';

const { myHand: hand, isCardPlayable, onCardClick: playCard, movement } = useGameSession();

const SINK = 104;
const MIN_EXPOSE = 22;
const MAX_SHARE = 0.52;
const EXPOSE_SHARE = 0.5;

const cardEls = ref([]);
const cardWidth = ref(0);
const expose = ref(0);

const hoverKey = ref('');
const detailKey = ref('');

const cardKeyOf = card => String(card?.instanceId ?? card?.id ?? '');
const raised = card => hoverKey.value === cardKeyOf(card);

const raise = card => (hoverKey.value = cardKeyOf(card));

const lower = card => {
  if (hoverKey.value === cardKeyOf(card)) hoverKey.value = '';
};

const orderedHand = computed(() => sortHandCards(hand.value));

const overlap = computed(() => Math.max(0, cardWidth.value - expose.value));

const slotStyle = (card, index) => ({
  marginLeft: index === 0 ? '0' : `-${overlap.value}px`,
  zIndex: raised(card) ? orderedHand.value.length + 1 : orderedHand.value.length - index,
});

const measure = () => {
  const width = cardEls.value?.[0]?.offsetWidth ?? 0;
  if (!width) return;
  cardWidth.value = width;
  const count = orderedHand.value.length;
  const unit = window.innerWidth / (window.innerWidth < 767 ? 360 : 1920);
  const target = width * EXPOSE_SHARE;
  const share = window.innerWidth * MAX_SHARE;
  const raw = count > 1 ? (share - width) / (count - 1) : target;
  expose.value = Math.max(MIN_EXPOSE * unit, Math.min(target, raw));
};

watch(
  () => orderedHand.value.length,
  () => nextTick(measure),
);

const isDisabled = card => !isCardPlayable(card);

// В перемещении карта с bonus сбрасывается кликом и усиливает действие — подсвечиваем её как бонус.
const isBoosted = card =>
  Boolean(movement.value) &&
  movement.value.source == null &&
  movement.value.bonusUsed !== true &&
  cardBonus(card) > 0 &&
  isCardPlayable(card);

const handClick = card => {
  if (!isCardPlayable(card)) return;
  playCard(card);
};

const detail = computed(
  () => orderedHand.value.find(card => cardKeyOf(card) === detailKey.value) ?? null,
);
const detailPlayable = computed(() => Boolean(detail.value) && isCardPlayable(detail.value));
const singleCard = computed(() => orderedHand.value.length < 2);

const openDetail = card => {
  detailKey.value = cardKeyOf(card);
};

const closeDetail = () => {
  detailKey.value = '';
};

const step = direction => {
  const list = orderedHand.value;
  if (list.length < 2) return;
  const index = list.findIndex(card => cardKeyOf(card) === detailKey.value);
  const next = (Math.max(0, index) + direction + list.length) % list.length;
  detailKey.value = cardKeyOf(list[next]);
};

const playDetail = () => {
  const card = detail.value;
  if (!card || !isCardPlayable(card)) return;
  playCard(card);
};

const onResize = () => measure();

onMounted(() => {
  measure();
  window.addEventListener('resize', onResize);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize);
});
</script>
