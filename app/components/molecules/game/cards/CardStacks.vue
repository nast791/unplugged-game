<template>
  <div class="flex flex-wrap items-start gap-12">
    <div
      v-for="stack in props.stacks"
      :key="stack.id"
      class="relative"
      :data-card-stack="stack.cards.length"
      :style="stackStyle(stack.cards.length)"
    >
      <div
        v-for="(card, index) in stack.cards"
        :key="card.instanceId"
        class="absolute top-0 left-0"
        :class="index > 0 && 'pointer-events-none'"
        :data-card-stack-layer="index"
        :style="layerStyle(index, stack.cards.length)"
      >
        <Card :card="card" mode="window" />
      </div>
    </div>
  </div>
</template>

<script setup>
// Стопки дублей карт
import Card from '~/components/molecules/game/cards/Card.vue';

const props = defineProps({
  stacks: { type: Array, default: () => [] },
});

/**
 * Стопка дублей: верхняя карта лежит как одиночная и она же сверху, копии — под ней, каждая ниже
 * на шаг, поэтому из-под верхней видна только их нижняя кромка, а по числу кромок — сколько копий.
 * Слой позиционирует обёртка, не карта: у корня `Card` свой `relative`, а в CSS `.relative` объявлен
 * позже `.absolute`, и `absolute` на самой карте проигрывал — копия вставала в поток на всю высоту.
 * Шаг в единицах `--spacing`: стопка растёт вместе с картой.
 */
const STACK_STEP = 12;
const CARD_WIDTH = 200;
const CARD_HEIGHT = 295;
const layerStyle = (index, count) => ({
  zIndex: count - index,
  transform: `translateY(calc(var(--spacing) * ${index * STACK_STEP}))`,
});
const stackStyle = count => ({
  width: `calc(var(--spacing) * ${CARD_WIDTH})`,
  height: `calc(var(--spacing) * ${CARD_HEIGHT + Math.max(0, count - 1) * STACK_STEP})`,
});
</script>
