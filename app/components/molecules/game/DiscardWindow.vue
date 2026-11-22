<template>
  <PileWindow name="discard" :title="title" close-label="Закрыть сброс">
    <p v-if="!groups.length" class="text-dim text-15">Сброс пуст</p>

    <ATabs v-else v-model="activeType" :items="tabs">
      <template v-for="group in groups" :key="group.type" #[group.type]>
        <div class="flex flex-wrap items-start gap-12">
          <div
            v-for="stack in group.stacks"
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
    </ATabs>
  </PileWindow>
</template>

<script setup>
import ATabs from '~/components/atoms/ATabs.vue';
import Card from '~/components/molecules/game/Card.vue';
import PileWindow from '~/components/molecules/game/PileWindow.vue';
import { cardType } from '~/constants/cards.js';
import { discardStacks } from '~/composables/game/useGameHelpers.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { useModalPayload } from '~/composables/ui/useModal.js';

const { players } = useGameSession();

const payload = useModalPayload('discard');
const target = computed(
  () =>
    (players.value ?? []).find(item => String(item.id) === String(payload.value?.playerId ?? '')) ??
    null,
);
const cards = computed(() => target.value?.discard ?? []);
// В заголовке — имя героя, а не игрока: в партии за столом герой и есть лицо, чья это стопка
const title = computed(() => {
  const hero = [...(target.value?.fighters ?? []), ...(target.value?.lost ?? [])].find(
    fighter => fighter.type === 'hero',
  );
  const owner = hero?.name || target.value?.name || target.value?.heroId;
  return owner ? `Сброс: ${owner}` : 'Сброс';
});

const groups = computed(() =>
  discardStacks(cards.value).map(group => ({
    type: group.type,
    label: cardType(group.type).label,
    count: group.stacks.reduce((sum, stack) => sum + stack.cards.length, 0),
    stacks: group.stacks,
  })),
);
const tabLabel = group => `${group.label} · ${group.count}`;
const tabs = computed(() =>
  groups.value.map(group => ({ id: group.type, label: tabLabel(group) })),
);
const activeType = ref('');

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

watch(
  groups,
  list => {
    if (list.some(group => group.type === activeType.value)) return;
    activeType.value = list[0]?.type ?? '';
  },
  { immediate: true },
);
</script>
