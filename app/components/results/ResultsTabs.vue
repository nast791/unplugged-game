<template>
  <ATabs
    v-model="active"
    :items="items"
    preset="heroCardTabs"
    indicator
    class="-mt-48 flex min-h-0 w-full flex-col gap-0"
    :ui="{
      tabs_root: 'flex min-h-0 w-full flex-col gap-0',
      tabs_list:
        'relative flex h-52 w-full flex-nowrap items-center gap-8 overflow-x-auto overflow-y-hidden p-0',
      tabs_trigger:
        'hover:text-white data-[state=active]:text-gold-soft relative inline-flex h-full items-center rounded-0 px-24 pt-0 pb-0 text-20 text-white whitespace-nowrap transition-colors disabled:text-dim/40 disabled:opacity-50 disabled:hover:text-dim/40 data-[state=active]:bg-transparent',
      tabs_indicator: 'bg-gold-soft absolute bottom-4 h-2',
      tabs_content: 'flex min-h-0 flex-1 flex-col',
    }"
  >
    <template v-for="entry in shown" :key="entry.playerId" #[entry.playerId]>
      <AScroll class="min-h-0" preset="scrollMatchStats">
        <ResultsHeroTab
          :entry="entry"
          :gender="heroGenderOf(entry)"
          :ongoing="ongoing"
          :achievements="achievementsOf(entry)"
        />
      </AScroll>
    </template>

    <template v-if="withTotal" #total>
      <AScroll class="min-h-0" preset="scrollMatchStats">
        <ul class="flex flex-col gap-10 pt-16 pb-24" data-stats-total>
          <ResultsHeroPlaceRow
            v-for="entry in totalEntries"
            :key="entry.playerId"
            :entry="entry"
            :name="heroNameOf(entry)"
            :state-text="resultStateOf(props.results, entry, heroNameOf, heroGenderOf)"
            :place="resultPlaceOf(props.results, entry)"
            :ongoing="ongoing"
            :damage-max="maxDamage"
            :combats-max="maxCombats"
          />
        </ul>
      </AScroll>
    </template>

    <template #log>
      <ResultsLogTab :results="props.results" />
    </template>
  </ATabs>
</template>

<script setup>
// Табы со статистикой
import ATabs from '~/components/atoms/ATabs.vue';
import AScroll from '~/components/atoms/AScroll.vue';
import { HINTS } from '#shared/constants/hints.js';
import { matchAchievements } from '#shared/helpers/results.js';
import ResultsHeroTab from '~/components/results/ResultsHeroTab.vue';
import ResultsHeroPlaceRow from '~/components/results/ResultsHeroPlaceRow.vue';
import ResultsLogTab from '~/components/results/ResultsLogTab.vue';
import { useHeroArt } from '~/composables/api/heroes.js';
import {
  resultFinalPlaceOf,
  resultPlaceOf,
  resultStateOf,
} from '~/composables/game/useGameHelpers.js';

const props = defineProps({
  results: { type: Object, default: null },
  ids: { type: Array, default: () => [] },
});

const { nameOf, genderOf } = useHeroArt();

const withTotal = computed(() => props.ids.map(String).includes('total'));
const seats = computed(() => props.ids.map(String).filter(id => id !== 'total'));
const ongoing = computed(() => props.results?.finished === false);

const heroNameOf = entry =>
  entry?.heroName ?? nameOf(entry?.heroId) ?? String(entry?.heroId ?? '—');
const heroGenderOf = entry => entry?.gender ?? genderOf(entry?.heroId);

const sortEntries = list => {
  if (!ongoing.value) {
    return [...list].sort((left, right) => {
      const placeDiff =
        (left.place ?? left.seat ?? 99) - (right.place ?? right.seat ?? 99);
      if (placeDiff !== 0) return placeDiff;
      // оба места 1 (или оба 2) в командной игре: живой выше, равных разводит порядок хода
      if (left.alive !== right.alive) return left.alive ? -1 : 1;
      return (Number(left.seat) || 99) - (Number(right.seat) || 99);
    });
  }
  return [...list].sort((left, right) => {
    if (left.alive !== right.alive) return left.alive ? -1 : 1;
    if (left.alive) {
      const health = (Number(right.hp) || 0) - (Number(left.hp) || 0);
      if (health !== 0) return health;
    } else {
      const place =
        (resultFinalPlaceOf(props.results, left) ?? 99) -
        (resultFinalPlaceOf(props.results, right) ?? 99);
      if (place !== 0) return place;
    }
    return (Number(left.seat) || 99) - (Number(right.seat) || 99);
  });
};

const shown = computed(() =>
  sortEntries(
    seats.value
      .map(id => props.results?.players?.find(entry => entry.playerId === id) ?? null)
      .filter(Boolean),
  ),
);

const totalEntries = computed(() => sortEntries(props.results?.players ?? []));

const achievementMap = computed(() => matchAchievements(props.results));

const achievementsOf = entry => achievementMap.value[String(entry?.playerId)] ?? [];

const maxDamage = computed(() =>
  Math.max(0, ...totalEntries.value.map(entry => Number(entry.stats?.damageDealt) || 0)),
);

const maxCombats = computed(() =>
  Math.max(
    0,
    ...totalEntries.value.map(
      entry => (Number(entry.stats?.combatsWon) || 0) + (Number(entry.stats?.combatsLost) || 0),
    ),
  ),
);

const items = computed(() => [
  ...(withTotal.value ? [{ id: 'total', label: HINTS.results.totalTab() }] : []),
  ...shown.value.map(entry => ({
    id: entry.playerId,
    label: heroNameOf(entry),
    disabled: ongoing.value && entry.alive === true,
  })),
  { id: 'log', label: HINTS.results.logTab() },
]);

const active = defineModel('active', { default: undefined });

watch(
  items,
  list => {
    if (list.some(item => item.id === active.value && !item.disabled)) return;
    active.value = (list.find(item => !item.disabled) ?? list[0])?.id;
  },
  { immediate: true },
);
</script>
