<template>
  <CardsWindow name="discard" :title="title" close-label="Закрыть сброс">
    <CardTabs v-if="tabs.length" :items="tabs">
      <template v-for="group in groups" :key="group.type" #[group.type]>
        <CardStacks :stacks="group.stacks" />
      </template>
      <template #destroyed>
        <CardStacks :stacks="destroyedStacks" />
      </template>
    </CardTabs>
    <p v-else class="text-dim text-15">Сброс пуст</p>
  </CardsWindow>
</template>

<script setup>
// Окно карт сброса
import CardsWindow from '~/components/molecules/game/cards/CardsWindow.vue';
import CardStacks from '~/components/molecules/game/cards/CardStacks.vue';
import CardTabs from '~/components/molecules/game/cards/CardTabs.vue';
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
const destroyedCards = computed(() => target.value?.destroyed ?? []);
const destroyedStacks = computed(() =>
  discardStacks(destroyedCards.value).flatMap(group => group.stacks),
);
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

const tabs = computed(() => [
  ...groups.value.map(group => ({ id: group.type, label: `${group.label} · ${group.count}` })),
  ...(destroyedCards.value.length > 0
    ? [{ id: 'destroyed', label: `Уничтожены · ${destroyedCards.value.length}` }]
    : []),
]);
</script>
