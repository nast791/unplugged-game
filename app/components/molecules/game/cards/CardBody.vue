<template>
  <div
    class="flex min-h-0 flex-1 flex-col gap-6 px-8 pb-8 transition-[padding-top] ease-out"
    :class="props.collapsed ? 'pt-36' : 'pt-8'"
  >
    <p
      class="shrink-0 leading-[1.05] font-semibold tracking-tight text-white uppercase"
      :class="[titleInset, props.mode === 'detail' ? 'text-13' : 'text-15']"
    >
      {{ card.title }}
    </p>

    <div class="h-[calc(var(--spacing)*0.25)] w-full shrink-0 bg-[var(--card-line)]" />

    <AScroll class="-mr-8 min-h-0 flex-1" :ui="scrollUi">
      <CardText
        :text="card.text"
        :highlight="props.highlight"
        :tone="props.mode === 'detail' ? 'detail' : 'card'"
      />

      <CardOptions v-if="options.length" :options="options" class="mt-6" />
    </AScroll>

    <div class="flex min-w-0 items-center justify-end gap-4 leading-none">
      <ATooltip :text="TOOLTIPS.card.fighter({ name: ownerLabel })">
        <span class="text-13 min-w-0 truncate text-white">{{ ownerLabel }}</span>
      </ATooltip>
      <div class="h-13 w-1 min-w-0 bg-white/30" />
      <ATooltip v-if="card.quantity != null" :text="TOOLTIPS.card.copies({ count: card.quantity })">
        <span class="text-13 min-w-0 text-white/75">×{{ card.quantity }}</span>
      </ATooltip>
    </div>
  </div>
</template>

<script setup>
// Нижняя часть карты: заголовок, текст, варианты, владелец
import AScroll from '~/components/atoms/AScroll.vue';
import ATooltip from '~/components/atoms/ATooltip.vue';
import CardOptions from '~/components/molecules/game/cards/CardOptions.vue';
import CardText from '~/components/molecules/game/cards/CardText.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { useGameSession } from '~/composables/game/useGameSession.js';

const props = defineProps({
  card: { type: Object, required: true },
  mode: { type: String, default: 'hand' },
  highlight: { type: Array, default: () => [] },
  collapsed: { type: Boolean, default: false },
  /** Готовая подпись владельца: вне партии сессии нет, имя бойца передаёт вызывающая сторона. */
  ownerLabel: { type: String, default: '' },
});

const { cardFighterLabel } = useGameSession();

// Скролл текста — та же вторая тонкая рамка карты: волосяная полоса в её тоне (`--card-line`),
// а не светлый жёлоб пресета `app/ui/scroll.js`. Курсор — рука захвата: полоса тянется мышью,
// поэтому при нажатии она сжимается (`cursor-grabbing`)
const scrollUi = {
  scroll_viewport: 'pr-8',
  scrollbar_y: 'm-2 flex w-1 cursor-grab justify-center rounded-8 bg-transparent',
  thumb_y: 'relative w-full! cursor-grab rounded-8 bg-[var(--card-line)] active:cursor-grabbing',
};

const titleInset = computed(() => (props.card.bonus || props.mode !== 'hand' ? 'pr-32' : null));
const options = computed(() => props.card.options ?? []);

const capitalize = text => (text ? text[0].toUpperCase() + text.slice(1) : text);
const ownerLabel = computed(() =>
  capitalize(props.ownerLabel) || capitalize(cardFighterLabel(props.card)),
);
</script>
