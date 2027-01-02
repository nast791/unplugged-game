<template>
  <div class="flex min-h-0 flex-1 items-start gap-32">
    <HeroDeckFilters
      :stats="stats"
      :groups="groups"
      :active="active"
      @toggle="toggle"
      @reset="reset"
    />

    <div v-if="!hasFilters || filtered.length" class="min-w-0 flex-1 overflow-x-auto">
      <div
        v-if="!hasFilters"
        class="grid w-full min-w-850 grid-cols-[repeat(4,calc(var(--spacing)*208))] justify-between gap-x-6 gap-y-12"
      >
        <div v-for="column in columns" :key="column.type" class="flex flex-col items-center gap-12">
          <div
            v-for="card in column.cards"
            :key="card.id"
            class="h-[calc(var(--spacing)*312)] w-full"
          >
            <Card
              :card="card"
              mode="window"
              :owner-label="ownerLabel(card)"
              :tone="`card-${card.type}`"
              class="origin-top-left scale-[1.04]"
            />
          </div>
        </div>
      </div>

      <div
        v-else
        class="grid w-full min-w-850 grid-cols-[repeat(4,calc(var(--spacing)*208))] justify-between gap-x-6 gap-y-12"
      >
        <div
          v-for="card in filtered"
          :key="card.id"
          class="h-[calc(var(--spacing)*312)] w-full"
        >
          <Card
            :card="card"
            mode="window"
            :owner-label="ownerLabel(card)"
            :tone="`card-${card.type}`"
            class="origin-top-left scale-[1.04]"
          />
        </div>
      </div>
    </div>

    <HeroDeckEmpty
      v-else
      :card-back="hero.cardBack"
      :color="hero.color"
      @reset="reset"
    />
  </div>
</template>

<script setup>
// Вкладка «Колода» карточки героя
import Card from '~/components/cards/Card.vue';
import HeroDeckEmpty from '~/components/heroes/HeroDeckEmpty.vue';
import HeroDeckFilters from '~/components/heroes/HeroDeckFilters.vue';
import { CARD_TYPES, CARD_TYPE_ORDER } from '~/constants/cards.js';
import { useStatuses } from '~/composables/api/statuses.js';
import { useTerrains } from '~/composables/api/terrains.js';
import { deckCopiesWhere, deckStats, filterDeckCards } from '#shared/helpers/heroDeck.js';

const props = defineProps({
  /** Модель карточки: `cards` (с метками), `tags` пака и `fighters` для подписи владельца. */
  hero: { type: Object, required: true },
});

const { nameOf } = useTerrains();
const { statusOf } = useStatuses();

const active = reactive({ type: [], tag: [], terrain: [], status: [], fighter: [] });

const cards = computed(() => props.hero.cards ?? []);

const stats = computed(() => deckStats(cards.value));

const countFor = predicate => deckCopiesWhere(cards.value, predicate);

const typeItems = computed(() =>
  CARD_TYPE_ORDER.map(id => ({
    id,
    label: CARD_TYPES[id].label,
    // точка берёт тот же фон, что лейбл карты, поэтому меняется вместе с ним
    dot: CARD_TYPES[id].plate,
    count: countFor(card => card.type === id),
  })),
);

const tagItems = computed(() =>
  (props.hero.tags ?? [])
    .map(tag => ({
      id: String(tag.id),
      label: String(tag.name ?? tag.id),
      count: countFor(card => (card.tags ?? []).map(String).includes(String(tag.id))),
    }))
    .filter(item => item.count > 0),
);

const terrainItems = computed(() => {
  const ids = [...new Set(cards.value.flatMap(card => (card.terrains ?? []).map(String)))];
  return ids
    .map(id => ({
      id,
      label: nameOf(id) ?? id,
      count: countFor(card => (card.terrains ?? []).map(String).includes(id)),
    }))
    .sort((left, right) => left.label.localeCompare(right.label, 'ru'));
});

const fighterName = binding => {
  if (binding === 'any') return 'Любой';

  const fighter = (props.hero.fighters ?? []).find(
    item => String(item.id) === String(binding) || String(item.group) === String(binding),
  );
  return fighter?.name ?? String(binding);
};

const fighterItems = computed(() => {
  const bindings = [...new Set(cards.value.map(card => String(card.fighter ?? 'any')))];
  const fighters = props.hero.fighters ?? [];
  const heroId = String(fighters.find(fighter => fighter.type === 'hero')?.id ?? '');
  const assistants = [
    ...new Set(
      fighters
        .filter(fighter => fighter.type === 'assistant')
        .map(fighter => String(fighter.group ?? fighter.id)),
    ),
  ];

  // порядок как на карточке: герой, его помощники по порядку пака, затем «любой»
  const rank = binding => {
    if (binding === heroId) return 0;
    const assistantIndex = assistants.indexOf(binding);
    if (assistantIndex >= 0) return 1 + assistantIndex;
    return binding === 'any' ? 1000 : 500;
  };

  return bindings
    .map(binding => ({
      id: binding,
      label: fighterName(binding),
      count: countFor(card => String(card.fighter ?? 'any') === binding),
    }))
    .sort((left, right) => rank(left.id) - rank(right.id) || left.label.localeCompare(right.label, 'ru'));
});

const statusItems = computed(() => {
  const ids = [...new Set(cards.value.flatMap(card => (card.statuses ?? []).map(String)))];
  return ids
    .map(id => ({
      id,
      label: statusOf(id)?.title ?? id,
      count: countFor(card => (card.statuses ?? []).map(String).includes(id)),
    }))
    .sort((left, right) => left.label.localeCompare(right.label, 'ru'));
});

const groups = computed(() =>
  [
    { key: 'type', title: 'Типы', items: typeItems.value },
    { key: 'tag', title: 'Теги', items: tagItems.value },
    { key: 'terrain', title: 'Земли', items: terrainItems.value },
    { key: 'status', title: 'Статусы', items: statusItems.value },
    { key: 'fighter', title: 'Бойцы', items: fighterItems.value },
  ].filter(group => group.items.length > 0),
);

const columns = computed(() =>
  CARD_TYPE_ORDER.map(type => ({
    type,
    cards: cards.value.filter(card => card.type === type),
  })),
);

const filtered = computed(() => filterDeckCards(cards.value, active, CARD_TYPE_ORDER));

const hasFilters = computed(() => Object.values(active).some(selected => selected.length > 0));

/** Подпись владельца карты: на странице героя игровой сессии нет, поэтому имя берём из пака. */
const ownerLabel = card => fighterName(String(card.fighter ?? 'any'));

const toggle = (group, id) => {
  const selected = active[group];
  const index = selected.indexOf(id);
  if (index === -1) selected.push(id);
  else selected.splice(index, 1);
};

const reset = () => {
  for (const key of Object.keys(active)) active[key] = [];
};

// Фильтры принадлежат колоде: при смене героя сбрасываем их, иначе чужой фильтр (например, «Тото»)
// остаётся невидимым в новой панели и гасит выдачу
watch(() => props.hero.id, reset);
</script>
