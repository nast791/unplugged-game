<template>
  <AModal
    name="results"
    :open="props.open"
    :title="title"
    :description="summaryText"
    preset="modalParty"
    :close-btn="false"
    :close-on-overlay="false"
    :close-on-escape="false"
    :scroll="false"
    :ui="{
      modal_content: 'w-1440',
      modal_header: 'block p-0',
      modal_body: 'flex flex-col px-24 pt-0 pb-0',
      modal_footer: 'block p-0',
    }"
  >
    <template #header>
      <div class="flex min-h-234 items-start justify-between gap-24 px-24 pt-24">
        <div class="flex min-w-0 flex-1 flex-col gap-8">
          <h2
            class="text-26 leading-none font-normal tracking-[0.12em] text-white uppercase"
            data-results-title
          >
            {{ title }}
          </h2>

          <div class="flex flex-wrap items-center justify-between gap-x-24 gap-y-6">
            <p class="text-16 text-dim" data-results-summary>{{ summaryText }}</p>

            <p
              v-if="selectedEntry"
              class="text-16 text-dim whitespace-nowrap"
              data-results-hero-state
            >
              {{ selectedStateLine }}
            </p>
          </div>

          <p v-if="showTimeout" class="text-15 text-dim" data-results-timeout>
            {{ HINTS.results.timeout() }}
          </p>
        </div>

        <ResultsHeroFrame v-if="avatar" :src="avatar.src" :name="avatar.name" />
      </div>
    </template>

    <ResultsTabs v-model:active="activeTab" :results="props.results" :ids="props.ids" />

    <template #footer>
      <div class="party-menu-divider mx-24 h-2 shrink-0" aria-hidden="true" />

      <div class="flex flex-wrap items-center justify-end gap-12 px-24 py-24">
        <AButton
          v-if="canWatch"
          variant="secondary"
          class="h-52 min-w-180 rounded-7 text-20"
          data-results-watch
          @click="emit('watch')"
        >
          {{ HINTS.results.watch() }}
        </AButton>

        <AButton
          variant="bronze"
          class="h-52 min-w-180"
          data-results-leave
          @click="emit('leave')"
        >
          {{ HINTS.results.leave() }}
        </AButton>
      </div>
    </template>
  </AModal>
</template>

<script setup>
// Итоги партии: поражение, «поражение = конец партии» и итог одним окном
import AModal from '~/components/atoms/AModal.vue';
import AButton from '~/components/atoms/AButton.vue';
import ResultsHeroFrame from '~/components/results/ResultsHeroFrame.vue';
import ResultsTabs from '~/components/results/ResultsTabs.vue';
import { HINTS } from '#shared/constants/hints.js';
import { resultMoodOf } from '#shared/helpers/results.js';
import { modes } from '#shared/constants/modes.js';
import { useHeroArt } from '~/composables/api/heroes.js';
import { resultStateOf } from '~/composables/game/useGameHelpers.js';
import { WINDOWS } from '~/composables/results/useGameOverState.js';

/**
 * Окно поражения и окно итога — один экран с режимом (`WINDOWS`): различаются тем, кого показать,
 * что написать в заголовке и сколько кнопок дать. Мимо кнопок окно не закрывается: оверлей, `Esc` и
 * меню партии выключены — оно говорит игроку, что партия за него кончилась
 * (`app/composables/results/useGameOver.js`, `.docs/game-screen.md`, «Итоги партии»).
 */
const props = defineProps({
  open: { type: Boolean, default: false },
  mode: { type: String, default: '' },
  results: { type: Object, default: null },
  ids: { type: Array, default: () => [] },
  hero: { type: Object, default: null },
  winner: { type: Object, default: null },
  timeout: { type: Boolean, default: false },
  canWatch: { type: Boolean, default: false },
  durationMs: { type: Number, default: null },
});

const emit = defineEmits(['watch', 'leave']);

const { nameOf, genderOf, imageOf, artOf } = useHeroArt();

const isVictory = computed(() => props.mode !== WINDOWS.defeat && props.winner?.isMine === true);
const ongoing = computed(() => props.results?.finished === false);

const activeTab = ref('total');

watch(
  () => props.open,
  open => {
    if (open) activeTab.value = 'total';
  },
  { immediate: true },
);

const selectedEntry = computed(() => {
  if (activeTab.value === 'total') return null;
  return (
    (props.results?.players ?? []).find(
      entry => String(entry.playerId) === String(activeTab.value),
    ) ?? null
  );
});

const resultHeroName = entry =>
  entry?.heroName ?? nameOf(entry?.heroId) ?? String(entry?.heroId ?? '—');
const resultHeroGender = entry => entry?.gender ?? genderOf(entry?.heroId);

const selectedStateLine = computed(() => {
  const entry = selectedEntry.value;
  if (!entry) return '';
  const state = resultStateOf(props.results, entry, resultHeroName, resultHeroGender);
  return `${state} · ${HINTS.results.health({ hp: entry.hp, maxHp: entry.maxHp })}`;
});

// «Смотреть партию» есть только в окне поражения: там партия ещё идёт, и досмотр — осмысленный выбор
const canWatch = computed(() => props.mode === WINDOWS.defeat && props.canWatch);

const showTimeout = computed(() => !isVictory.value && props.timeout);

const title = computed(() => {
  if (!props.mode) return '';
  return isVictory.value ? HINTS.results.victory() : HINTS.results.defeat();
});

const titleMode = computed(() => modes.find(entry => entry.name === props.results?.mode) ?? null);

const summaryText = computed(() => {
  const result = props.results;
  const round = Number(result?.round) || 0;
  const mode = titleMode.value?.title ?? (result?.mode ? String(result.mode) : '');
  const parts = [];

  if (ongoing.value) {
    if (round) parts.push(HINTS.results.round({ round }));
    if (mode) parts.push(mode);
    parts.push(HINTS.results.continues());
    const remaining = (result?.players ?? []).filter(entry => entry.alive).length;
    parts.push(HINTS.results.playersLeft({ count: remaining }));
    return parts.join(' · ');
  }

  if (round) parts.push(HINTS.results.rounds({ round }));
  if (props.durationMs != null) parts.push(HINTS.results.duration({ ms: props.durationMs }));
  if (mode) parts.push(mode);
  if (titleMode.value?.formatTitle) parts.push(titleMode.value.formatTitle);
  return parts.join(' · ');
});

const ownHero = computed(() => (isVictory.value ? props.winner : (props.hero ?? props.winner)));

const avatarHero = computed(() => selectedEntry.value ?? ownHero.value);

const avatar = computed(() => {
  const hero = avatarHero.value;
  if (!hero) return null;

  const name = hero.heroName ?? hero.name ?? nameOf(hero.heroId);
  const mood = resultMoodOf(props.results, hero);
  return {
    src:
      (mood ? artOf(hero.heroId, mood) : null) ??
      hero.portrait ??
      hero.image ??
      imageOf(hero.heroId) ??
      '',
    name: name ?? String(hero.heroId ?? ''),
  };
});
</script>
