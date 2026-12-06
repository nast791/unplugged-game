<template>
  <ATabs v-model="active" :items="items" class="min-h-0 w-full">
    <template v-for="entry in shown" :key="entry.playerId" #[entry.playerId]>
      <AScroll class="min-h-0" :class="CONTENT_SCROLL">
        <ul class="flex flex-col gap-6 py-2" :data-stats-hero="entry.playerId">
          <li v-for="line in linesOf(entry)" :key="line.key" class="text-15 leading-[1.25]">
            {{ line.text }}
          </li>
        </ul>
      </AScroll>
    </template>

    <template v-if="withTotal" #total>
      <AScroll class="min-h-0" :class="CONTENT_SCROLL">
        <ul class="flex flex-col gap-8 py-2" data-stats-total>
          <li
            v-for="entry in totalEntries"
            :key="entry.playerId"
            class="flex flex-col gap-2"
            :data-stats-seat="entry.playerId"
          >
            <span class="flex items-baseline justify-between gap-8">
              <span class="text-16 font-semibold">{{ heroNameOf(entry) }}</span>
              <span class="text-13 text-dim">{{ HINTS.results.seat({ seat: placeOf(entry) }) }}</span>
            </span>

            <span class="text-13 text-dim leading-[1.25]">{{ stateOf(entry) }}</span>

            <span class="text-13 text-dim leading-[1.25]">
              {{ damageOf(entry) }} · {{ combatsOf(entry) }}
            </span>
          </li>
        </ul>
      </AScroll>
    </template>
  </ATabs>
</template>

<script setup>
// Блок статистики окон победы/поражения
import ATabs from '~/components/atoms/ATabs.vue';
import AScroll from '~/components/atoms/AScroll.vue';
import { HINTS } from '#shared/constants/hints.js';
import { useHeroArt } from '~/composables/api/heroes.js';

const props = defineProps({
  results: { type: Object, default: null },
  ids: { type: Array, default: () => [] },
});

const { nameOf } = useHeroArt();

const withTotal = computed(() => props.ids.map(String).includes('total'));
const seats = computed(() => props.ids.map(String).filter(id => id !== 'total'));

const shown = computed(() =>
  seats.value
    .map(id => props.results?.players?.find(entry => entry.playerId === id) ?? null)
    .filter(Boolean),
);

/**
 * Высота содержимого вкладки: не больше половины экрана, дальше — свой вертикальный скролл. Так окно
 * не растягивает список, а длинная сводка остаётся читаемой (просьба владельца: «скролл на контенте
 * каждого таба, если не влезает»).
 */
const CONTENT_SCROLL = 'max-h-[52dvh]';

const heroNameOf = entry =>
  entry?.heroName ?? nameOf(entry?.heroId) ?? String(entry?.heroId ?? '—');

/** Место в партии: 1 — победитель, дальше по выбыванию; в идущей партии — порядок хода. */
const placeOf = entry => entry?.place ?? entry?.seat ?? null;

/** Общая вкладка: первое место сверху, последнее снизу (замечание владельца). */
const totalEntries = computed(() =>
  [...(props.results?.players ?? [])].sort(
    (left, right) => (placeOf(left) ?? 99) - (placeOf(right) ?? 99),
  ),
);

const killerNameOf = entry => {
  if (entry?.diedBy == null) return null;
  const killer = props.results?.players?.find(other => other.playerId === entry.diedBy);
  return killer ? heroNameOf(killer) : null;
};

const stateOf = entry => {
  if (entry.alive) return HINTS.results.stateAlive();
  if (entry.resigned) {
    return entry.resignReason === 'timeout'
      ? HINTS.results.stateTimeout()
      : HINTS.results.stateResigned();
  }
  const round = Number(entry.diedRound) || 1;
  const killer = killerNameOf(entry);
  return killer == null
    ? HINTS.results.stateFallen({ round })
    : HINTS.results.stateFallenBy({ round, hero: killer });
};

const healthOf = entry => HINTS.results.health({ hp: entry.hp, maxHp: entry.maxHp });

const damageOf = entry =>
  HINTS.results.damage({
    dealt: entry.stats?.damageDealt ?? 0,
    taken: entry.stats?.damageTaken ?? 0,
  });

const combatsOf = entry =>
  HINTS.results.combats({
    won: entry.stats?.combatsWon ?? 0,
    lost: entry.stats?.combatsLost ?? 0,
  });

const linesOf = entry => [
  { key: 'state', text: stateOf(entry) },
  { key: 'health', text: healthOf(entry) },
  { key: 'damage', text: damageOf(entry) },
  { key: 'combats', text: combatsOf(entry) },
  {
    key: 'kills',
    text: HINTS.results.kills({
      heroes: entry.stats?.heroKills ?? 0,
      fighters: entry.stats?.kills ?? 0,
    }),
  },
  {
    key: 'cards',
    text: HINTS.results.cards({
      played: entry.stats?.cardsPlayed ?? 0,
      left: entry.deckLeft ?? 0,
    }),
  },
];

const items = computed(() => [
  ...(withTotal.value ? [{ id: 'total', label: HINTS.results.totalTab() }] : []),
  ...shown.value.map(entry => ({ id: entry.playerId, label: heroNameOf(entry) })),
]);

const active = ref(items.value[0]?.id);

watch(
  items,
  list => {
    if (list.some(item => item.id === active.value)) return;
    active.value = list[0]?.id;
  },
  { immediate: true },
);
</script>
