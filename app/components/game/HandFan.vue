<template>
  <Teleport to="body" :disabled="!pendingKey">
    <section
      v-if="orderedHand.length"
      data-hand-fan
      data-keep-selection
      class="pointer-events-none fixed right-0 flex items-end justify-end"
      :class="pendingKey ? 'z-[85]' : 'z-20'"
      :style="{ bottom: `calc(var(--spacing) * -${SINK})` }"
    >
      <div
        class="flex items-end pr-10"
        :class="pendingKey ? 'pointer-events-none' : 'pointer-events-auto'"
      >
        <div
          v-for="(card, index) in orderedHand"
          :key="cardKeyOf(card)"
          ref="cardEls"
          class="cursor-pointer transition-opacity duration-200"
          :class="pendingKey && !raised(card) ? 'opacity-0' : null"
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
                @click="handClick(card, $event)"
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
  </Teleport>
</template>

<script setup>
// Рука с картами
import { cardBonus } from '#shared/helpers/cards.js';
import { plural } from '#shared/helpers/plural.js';
import ATooltip from '~/components/atoms/ATooltip.vue';
import Card from '~/components/cards/Card.vue';
import CardZoom from '~/components/cards/CardZoom.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { sortHandCards } from '~/composables/game/useGameHelpers.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { rememberEffectRevealSource } from '~/composables/game/useEffectReveal.js';
import { askConfirm } from '~/composables/ui/useConfirm.js';

const {
  myHand: hand,
  isCardPlayable,
  onCardClick: playCard,
  movement,
  combat,
  you,
} = useGameSession();

const SINK = 104;
const MIN_EXPOSE = 22;
const MAX_SHARE = 0.52;
const EXPOSE_SHARE = 0.5;

const cardEls = ref([]);
const cardWidth = ref(0);
const expose = ref(0);

const hoverKey = ref('');
const detailKey = ref('');
const pendingKey = ref('');

const cardKeyOf = card => String(card?.instanceId ?? card?.id ?? '');
const raised = card => hoverKey.value === cardKeyOf(card) || pendingKey.value === cardKeyOf(card);

const raise = card => (hoverKey.value = cardKeyOf(card));

const lower = card => {
  if (hoverKey.value === cardKeyOf(card)) hoverKey.value = '';
};

const orderedHand = computed(() => sortHandCards(hand.value));

// Карта атаки остаётся в руке, пока выбирают атакующего/цель; не гасим её как недоступную.
const pendingAttackCardId = computed(() => {
  const value = combat?.value ?? null;
  if (!value || (value.stage !== 'attacker' && value.stage !== 'target')) return null;
  if (String(value.attackerPlayerId ?? '') !== String(you?.value ?? '')) return null;
  return value.attackCard ? cardKeyOf(value.attackCard) : null;
});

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

const isDisabled = card =>
  !isCardPlayable(card) && cardKeyOf(card) !== pendingAttackCardId.value;

const isBoosted = card =>
  Boolean(movement.value) &&
  movement.value.source == null &&
  movement.value.bonusUsed !== true &&
  cardBonus(card) > 0 &&
  isCardPlayable(card);

const boostText = card => {
  const bonus = cardBonus(card);
  const title = String(card?.title ?? card?.id ?? '');
  return `Вы действительно хотите сбросить карту «${title}» для увеличения дальности перемещения своих бойцов на ${bonus} ${plural(bonus, 'клетку', 'клетки', 'клеток')}?`;
};

const requestPlay = async (card, sourceElement = null) => {
  if (!isCardPlayable(card)) return;
  if (!isBoosted(card)) {
    rememberEffectRevealSource(card, sourceElement?.getBoundingClientRect?.());
    playCard(card);
    return;
  }
  pendingKey.value = cardKeyOf(card);
  const confirmed = await askConfirm({
    title: 'Сбросить карту?',
    text: boostText(card),
    confirmLabel: 'Сбросить',
    keepHand: true,
  });
  pendingKey.value = '';
  if (confirmed) {
    rememberEffectRevealSource(card, sourceElement?.getBoundingClientRect?.());
    playCard(card);
  }
};

const sourceElementOf = (card, event) => {
  const target = event?.currentTarget;
  if (target?.getBoundingClientRect) return target;
  const index = orderedHand.value.findIndex(entry => cardKeyOf(entry) === cardKeyOf(card));
  const slot = index >= 0 ? cardEls.value?.[index] : null;
  return slot?.querySelector?.('[data-hand-card]') ?? slot ?? null;
};

const handClick = (card, event) => {
  if (!isCardPlayable(card)) return;
  void requestPlay(card, sourceElementOf(card, event));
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
  const zoomCard = document.querySelector('[data-zoom-card]');
  const fromHand = sourceElementOf(card);
  // Атака/гибрид остаются в руке до выбора цели — и летят потом именно из руки, а не из зума.
  const sourceElement =
    card?.type === 'attack' || card?.type === 'hybrid'
      ? (fromHand ?? zoomCard)
      : (zoomCard ?? fromHand);
  closeDetail();
  void requestPlay(card, sourceElement);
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
