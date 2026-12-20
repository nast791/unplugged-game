<template>
  <ATabs
    v-model="active"
    :items="items"
    preset="heroCardTabs"
    indicator
    class="-mt-52 flex min-h-0 w-full flex-col gap-0"
    :ui="{
      tabs_root: 'flex min-h-0 w-full flex-col gap-0',
      tabs_list:
        'relative flex h-52 w-full flex-nowrap items-center gap-8 overflow-x-auto overflow-y-hidden p-0',
      tabs_trigger:
        'hover:text-white data-[state=active]:text-gold-soft relative inline-flex h-full items-center rounded-0 px-40 pt-0 pb-0 text-20 text-white whitespace-nowrap transition-colors disabled:text-dim/40 disabled:opacity-50 disabled:hover:text-dim/40 data-[state=active]:bg-transparent',
      tabs_indicator: 'bg-gold-soft absolute bottom-0 h-3',
      tabs_content: 'flex min-h-0 flex-1 flex-col pt-24',
    }"
  >
    <template v-for="entry in shown" :key="entry.playerId" #[entry.playerId]>
      <AScroll class="min-h-0" :class="CONTENT_SCROLL" :ui="SCROLL_UI">
        <HeroMatchTab
          :entry="entry"
          :state-text="stateOf(entry)"
          :place="displayPlaceOf(entry)"
          :ongoing="ongoing"
          :achievements="achievementsOf(entry)"
        />
      </AScroll>
    </template>

    <template v-if="withTotal" #total>
      <AScroll class="min-h-0" :class="CONTENT_SCROLL" :ui="SCROLL_UI">
        <ul class="flex flex-col gap-10" data-stats-total>
          <HeroResultRow
            v-for="entry in totalEntries"
            :key="entry.playerId"
            :entry="entry"
            :name="heroNameOf(entry)"
            :state-text="stateOf(entry)"
            :badges="ongoing ? [] : badgesOf(entry)"
            :place="displayPlaceOf(entry)"
            :ongoing="ongoing"
            :damage-max="maxDamage"
            :combats-max="maxCombats"
          />
        </ul>
      </AScroll>
    </template>
  </ATabs>
</template>

<script setup>
// Табы со статистикой
import ATabs from '~/components/atoms/ATabs.vue';
import AScroll from '~/components/atoms/AScroll.vue';
import { ACHIEVEMENT_TEXTS, HINTS } from '#shared/constants/hints.js';
import { matchAchievements } from '#shared/helpers/results.js';
import HeroMatchTab from '~/components/molecules/game/finish/HeroMatchTab.vue';
import HeroResultRow from '~/components/molecules/game/finish/HeroResultRow.vue';
import { useHeroArt } from '~/composables/api/heroes.js';

const props = defineProps({
  results: { type: Object, default: null },
  ids: { type: Array, default: () => [] },
});

const { nameOf } = useHeroArt();

const withTotal = computed(() => props.ids.map(String).includes('total'));
const seats = computed(() => props.ids.map(String).filter(id => id !== 'total'));
const ongoing = computed(() => props.results?.finished === false);
const totalPlayers = computed(() => (props.results?.players ?? []).length);

const heroNameOf = entry =>
  entry?.heroName ?? nameOf(entry?.heroId) ?? String(entry?.heroId ?? '—');

const finalPlaceOf = entry => {
  const outSeq = Number(entry?.outSeq) || 0;
  if (outSeq <= 0 || totalPlayers.value <= 0) return null;
  return totalPlayers.value - outSeq + 1;
};

/** Место в партии: 1 — победитель, дальше по выбыванию; в идущей партии у выбывших — с конца. */
const displayPlaceOf = entry => {
  if (ongoing.value) return entry?.alive ? null : finalPlaceOf(entry);
  return entry?.place ?? entry?.seat ?? null;
};

const sortEntries = list => {
  if (!ongoing.value) {
    return [...list].sort(
      (left, right) => (left.place ?? left.seat ?? 99) - (right.place ?? right.seat ?? 99),
    );
  }
  return [...list].sort((left, right) => {
    if (left.alive !== right.alive) return left.alive ? -1 : 1;
    if (left.alive) {
      const health = (Number(right.hp) || 0) - (Number(left.hp) || 0);
      if (health !== 0) return health;
    } else {
      const place = (finalPlaceOf(left) ?? 99) - (finalPlaceOf(right) ?? 99);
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

const CONTENT_SCROLL = 'max-h-[calc(90dvh_-_392*var(--spacing))]';
const SCROLL_UI = {
  scroll_root: 'flex-auto',
  scroll_viewport: 'h-auto min-h-0 w-full flex-auto',
};

const totalEntries = computed(() => sortEntries(props.results?.players ?? []));

const achievementMap = computed(() => matchAchievements(props.results));

const achievementsOf = entry => achievementMap.value[String(entry?.playerId)] ?? [];

const badgesOf = entry => {
  if (Array.isArray(entry?.badges)) return entry.badges.slice(0, 2);
  return achievementsOf(entry)
    .slice(0, 2)
    .map(achievement => ACHIEVEMENT_TEXTS[achievement.id]?.title ?? achievement.id);
};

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

const items = computed(() =>
  [
    ...(withTotal.value ? [{ id: 'total', label: HINTS.results.totalTab() }] : []),
    ...shown.value.map(entry => ({
      id: entry.playerId,
      label: heroNameOf(entry),
      disabled: ongoing.value && entry.alive === true,
    })),
  ].slice(0, 5),
);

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
