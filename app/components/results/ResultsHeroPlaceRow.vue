<template>
  <li
    class="finish-row rounded-8 flex items-center gap-24 px-24 py-12"
    :class="isWinner ? 'finish-row--winner' : ''"
    data-stats-seat
  >
    <div
      v-if="showHealth"
      class="flex shrink-0 items-center justify-center gap-8"
      data-stats-health
    >
      <span class="sr-only">
        {{ HINTS.results.health({ hp: props.entry.hp, maxHp: props.entry.maxHp }) }}
      </span>
      <span class="text-brick text-26 shrink-0 leading-none" aria-hidden="true">♥</span>
      <span class="text-20 text-cream font-semibold lining-nums" aria-hidden="true">
        {{ healthValue }}
      </span>
    </div>

    <template v-else>
      <span class="sr-only">{{ seatLabel }}</span>

      <div class="flex shrink-0 items-center gap-8" aria-hidden="true">
        <span
          class="text-52 w-36 shrink-0 text-left leading-none font-light lining-nums"
          :class="placeTone"
        >
          {{ place ?? '—' }}
        </span>
        <span
          v-if="place != null"
          class="h-52 from-app/20 via-app/80 to-app/20 w-3 shrink-0 rounded-full bg-gradient-to-b"
        />
      </div>
    </template>

    <div class="flex w-360 shrink-0 flex-col gap-4">
      <span class="text-22 truncate leading-none font-semibold text-white">{{ props.name }}</span>
      <span class="text-16 truncate leading-[1.25]" :class="subtleTone">{{ props.stateText }}</span>
    </div>

    <div class="flex min-w-0 flex-1 items-center" data-stats-owner>
      <div class="flex min-w-0 flex-col gap-6">
        <span
          class="text-11 leading-none font-medium tracking-[0.16em] uppercase"
          :class="subtleTone"
        >
          {{ HINTS.results.playedBy() }}
        </span>
        <span
          class="text-18 truncate leading-none font-semibold text-white"
          :title="ownerName"
        >
          {{ ownerName }}
        </span>
      </div>
    </div>

    <div class="flex shrink-0 items-end gap-20">
      <div class="flex w-130 flex-col gap-7" data-stats-metric="damage">
        <span class="flex items-baseline justify-between gap-8">
          <span class="text-16" :class="subtleTone">{{ HINTS.results.metricDamage() }}</span>
          <span class="text-18 text-cream font-semibold lining-nums">{{ damage }}</span>
        </span>
        <span class="bg-surface-3/80 block h-5 overflow-hidden rounded-full" aria-hidden="true">
          <span
            class="rounded-full from-gold-soft to-gold-light block h-full bg-gradient-to-r"
            :style="{ width: `${damagePercent}%` }"
          />
        </span>
      </div>

      <div class="flex w-130 flex-col gap-7" data-stats-metric="combats">
        <span class="flex items-baseline justify-between gap-8">
          <span class="text-16" :class="subtleTone">{{ HINTS.results.metricCombats() }}</span>
          <span class="text-18 text-cream font-semibold lining-nums">{{ combats }}</span>
        </span>
        <span class="bg-surface-3/80 block h-5 overflow-hidden rounded-full" aria-hidden="true">
          <span
            class="rounded-full from-gold-soft to-gold-light block h-full bg-gradient-to-r"
            :style="{ width: `${combatsPercent}%` }"
          />
        </span>
      </div>

      <div class="flex w-130 flex-col gap-7" data-stats-metric="cards">
        <span class="flex items-baseline justify-between gap-8">
          <span class="text-16" :class="subtleTone">{{ HINTS.results.metricCards() }}</span>
          <span class="text-18 text-cream font-semibold lining-nums">{{ cardsValue }}</span>
        </span>
        <span class="bg-surface-3/80 block h-5 overflow-hidden rounded-full" aria-hidden="true">
          <span
            class="rounded-full from-gold-soft to-gold-light block h-full bg-gradient-to-r"
            data-stats-card-bar
            :style="{ width: `${cardsPercent}%` }"
          />
        </span>
      </div>
    </div>
  </li>
</template>

<script setup>
// Плашка героя в общей вкладке итогов партии
import { HINTS } from '#shared/constants/hints.js';

const props = defineProps({
  entry: { type: Object, required: true },
  name: { type: String, default: '' },
  stateText: { type: String, default: '' },
  place: { type: Number, default: null },
  ongoing: { type: Boolean, default: false },
  damageMax: { type: Number, default: 0 },
  combatsMax: { type: Number, default: 0 },
});

const stats = computed(() => props.entry?.stats ?? {});

const place = computed(() => {
  const value = Number(props.place);
  return Number.isFinite(value) && value > 0 ? value : null;
});

const isWinner = computed(() => place.value === 1);

const subtleTone = computed(() => (isWinner.value ? 'text-cream' : 'text-dim'));

// кто играл за героя: у места компьютера имени нет, поэтому подписываем его ролью
const ownerName = computed(() => {
  if (String(props.entry?.control ?? 'human') === 'ai') return HINTS.results.ownerBot();
  return String(props.entry?.name ?? '').trim() || HINTS.results.ownerPlayer();
});

const showHealth = computed(() => props.ongoing && props.entry?.alive === true);

const seatLabel = computed(() => `${HINTS.results.seat({ seat: place.value })} `);

const healthValue = computed(() =>
  HINTS.results.healthShort({ hp: props.entry?.hp, maxHp: props.entry?.maxHp }),
);

const placeTone = computed(() => {
  if (place.value === 1) return 'text-gold-light';
  if (place.value === 2) return 'finish-place--silver';
  if (place.value === 3) return 'finish-place--bronze';
  if (place.value === 4) return 'finish-place--platinum';
  return 'text-dim';
});

const damage = computed(() => Number(stats.value.damageDealt) || 0);

const combats = computed(
  () => (Number(stats.value.combatsWon) || 0) + (Number(stats.value.combatsLost) || 0),
);

const cardsPlayed = computed(() => Number(stats.value.cardsPlayed) || 0);

const cardsTotal = computed(() => {
  const total = Number(props.entry?.cardsTotal);
  if (Number.isFinite(total)) return total;
  return (
    (Number(props.entry?.deckLeft) || 0) +
    (Number(props.entry?.handLeft) || 0) +
    (Number(props.entry?.discardCount) || 0) +
    (Number(props.entry?.destroyedCount) || 0)
  );
});

const cardsValue = computed(() =>
  cardsTotal.value > 0 ? `${cardsPlayed.value}/${cardsTotal.value}` : String(cardsPlayed.value),
);

const percent = (value, max) =>
  max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;

const damagePercent = computed(() => percent(damage.value, props.damageMax));
const combatsPercent = computed(() => percent(combats.value, props.combatsMax));
const cardsPercent = computed(() => percent(cardsPlayed.value, cardsTotal.value));
</script>
