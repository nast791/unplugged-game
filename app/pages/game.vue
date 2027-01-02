<template>
  <section
    class="bg-table text-ink relative h-full min-h-0 overflow-hidden"
    :inert="revealOpen ? true : null"
  >
    <APicture
      v-if="background?.url"
      :src="background.url"
      provider="none"
      loading="eager"
      alt=""
      aria-hidden="true"
      :ui="{ picture_root: 'rounded-0 bg-transparent' }"
      class="pointer-events-none absolute inset-0"
    />

    <GameBoard
      class="absolute inset-0"
      :interactive="boardReady"
      hp-badges
      @select-node="onCellClick"
      @select-fighter="onFighterClick"
    />

    <HintsWindow
      v-if="!revealOpen && !battleHintsOpen"
      :text="hintText"
      :tone="hintTone"
      class="z-[66]"
    />

    <div class="pointer-events-none absolute top-12 left-14 z-30 flex items-center gap-8">
      <NuxtLink to="/" class="pointer-events-auto inline-flex" aria-label="UnPlugged — на главную">
        <BrandLogo class="h-28 w-auto" />
      </NuxtLink>
    </div>

    <div
      class="pointer-events-none absolute inset-x-0 top-88 z-20 flex flex-col items-center gap-8 px-24"
    >
      <ChoicePanel
        v-if="!revealOpen"
        :hide-options="hintOptionsOpen"
        class="pointer-events-auto"
      />
    </div>

    <TopActions v-if="!revealOpen" :compact="compact" @toggle-view="toggleCompact" />

    <Teleport to="[data-layout='default']">
      <div
        v-if="!revealOpen"
        class="pointer-events-none absolute top-80 right-14 z-[95] flex flex-col items-end gap-8"
        :class="handShown ? 'bottom-205' : 'bottom-12'"
      >
        <div class="pointer-events-none relative z-20 flex flex-col items-end gap-6">
          <StatusPlaque :stage="stageLabel" :counter="stageTime" />

          <LimitPlaque
            :visible="activeLimitSeconds > 0"
            :expired="activeLimitExpired"
            :text="activeLimitExpired ? activeLimitExpiredText : activeLimitText"
          />
        </div>

        <GameLogPanel />
      </div>
    </Teleport>

    <BattleReveal :hint="gameHint" :compact="compact" />

    <EffectReveal />

    <GameHeroList v-if="railsShown" />

    <HandFan v-if="handShown" />

    <div
      v-if="isPlacement && !anyModalOpen"
      class="pointer-events-none absolute right-12 bottom-205 z-20 flex"
    >
      <PlacementTray class="pointer-events-auto" />
    </div>

    <template v-if="!revealOpen">
      <HandWindow />
      <DeckWindow />
      <DiscardWindow />

      <HeroDetailsModal />

      <ProfileModal />

      <SettingsModal />

      <ConfirmModal />

      <ResultsModal
        :open="kind != null"
        :mode="kind"
        :results="results"
        :ids="resultIds"
        :hero="defeatHero"
        :winner="winner"
        :timeout="defeatReason === 'timeout'"
        :can-watch="canWatch"
        :duration-ms="resultsDurationMs"
        @watch="watchGame"
        @leave="onLeaveGame"
      />

      <GameMenu />
    </template>
  </section>
</template>

<script setup>
import { HINTS } from '#shared/constants/hints.js';
import { LIMITS } from '#shared/constants/tuning.js';
import APicture from '~/components/atoms/APicture.vue';
import ChoicePanel from '~/components/game/ChoicePanel.vue';
import DeckWindow from '~/components/cards/DeckWindow.vue';
import DiscardWindow from '~/components/cards/DiscardWindow.vue';
import HandWindow from '~/components/cards/HandWindow.vue';
import LimitPlaque from '~/components/game/LimitPlaque.vue';
import StatusPlaque from '~/components/game/StatusPlaque.vue';
import PlacementTray from '~/components/game/PlacementTray.vue';
import BattleReveal from '~/components/game/BattleReveal.vue';
import GameBoard from '~/components/board/Board.vue';
import EffectReveal from '~/components/cards/EffectReveal.vue';
import HandFan from '~/components/game/HandFan.vue';
import GameHeroList from '~/components/game/GameHeroList.vue';
import GameLogPanel from '~/components/game/GameLogPanel.vue';
import HintsWindow from '~/components/game/HintsWindow.vue';
import TopActions from '~/components/game/TopActions.vue';
import ConfirmModal from '~/components/modals/ConfirmModal.vue';
import GameMenu from '~/components/game/GameMenu.vue';
import HeroDetailsModal from '~/components/heroes/HeroDetailsModal.vue';
import ProfileModal from '~/components/profile/ProfileModal.vue';
import ResultsModal from '~/components/results/ResultsModal.vue';
import SettingsModal from '~/components/settings/SettingsModal.vue';
import { useGameAi } from '~/composables/game/useGameAi.js';
import { railShown, stageClockLabel } from '~/composables/game/useGameHelpers.js';
import { useGameHint } from '~/composables/game/useGameHint.js';
import { effectRevealShown } from '~/composables/game/useEffectReveal.js';
import { useEffectChoicePause } from '~/composables/game/useEffectChoicePause.js';
import { useEffectResultPause } from '~/composables/game/useEffectResultPause.js';
import { battleRevealHints } from '~/composables/battle/useBattleRevealGate.js';
import { WINDOWS, useGameOver } from '~/composables/results/useGameOver.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { useGameLog } from '~/composables/game/useGameLog.js';
import { useGameView } from '~/composables/game/useGameView.js';
import { useProfile } from '~/composables/profile/useProfile.js';
import { ensureClock, useClock } from '~/composables/game/useClock.js';
import { useConfirm } from '~/composables/ui/useConfirm.js';
import { isAnyModalOpen } from '~/composables/ui/useModal.js';
import { useScreenBackground } from '~/composables/settings/useScreenBackground.js';
import { useSeoTitle } from '~/composables/ui/useSeoTitle';
import BrandLogo from '~/svg/brand/logo.svg';

const route = useRoute();
const { bootstrap, clear, gameId } = useGameView();
const { load: loadProfile } = useProfile();
const { open: gameLogOpen } = useGameLog();

const compact = ref(false);

/**
 * «Вкладка открыта»: партия живёт в памяти сервера, и пока экран открыт, он говорит об этом серверу —
 * такую партию лимит памяти не вытесняет (`LIMITS.partiesOpen`, `server/party.js`). Молчащий экран
 * сервер считает закрытым и волен вытеснить: так ушедшая в фон вкладка не держала память вечно.
 */
let partyTouch = null;

const keepPartyAlive = () => {
  const id = String(gameId.value ?? '');
  if (!id) return;
  $fetch('/api/party/touch', { method: 'POST', body: { gameId: id } }).catch(() => {});
};

onMounted(() => {
  void loadProfile();
  keepPartyAlive();
  partyTouch = setInterval(keepPartyAlive, LIMITS.partyTouch);
});

onUnmounted(() => {
  clearInterval(partyTouch);
  gameLogOpen.value = false;
});

const toggleCompact = () => {
  compact.value = !compact.value;
};

// Заголовок и текст окна ошибки берёт `error.vue` (код + message), поэтому `statusMessage` не передаём:
// h3 чистит его от нелатинских символов и ругается в консоль («Please prefer using `message`»).
const partyFailure = err => {
  const status = Number(err?.statusCode ?? err?.status ?? err?.data?.statusCode ?? 0);
  if (status === 404) {
    return {
      statusCode: 404,
      message:
        'Сервер держит партии в памяти и теряет их при перезапуске: этой партии у него больше нет. Начните новую из лобби.',
    };
  }
  if (!status) {
    return {
      statusCode: 404,
      message:
        'Этой вкладке партия неизвестна — она открыта заново или в другом окне. Начните новую из лобби.',
    };
  }
  return {
    statusCode: status,
    message: err instanceof Error ? err.message : 'Сервер не отдал партию',
  };
};

onUnmounted(() => clear());

if (!route.query.gameId || !route.query.playerId) {
  await navigateTo('/');
} else {
  try {
    await bootstrap(String(route.query.gameId), String(route.query.playerId));
  } catch (err) {
    await showError(partyFailure(err));
  }
}

const {
  view,
  steps,
  actingPlayerId,
  isHumanSeat,
  resignByTimeout,
  isGameOver,
  pending,
  error,
  hint,
  isPlacement,
  boardInteractive,
  choiceEntries,
  choiceCards,
  effectChoiceAwaiting,
  effectResultAwaiting,
  finishEffectChoice,
  finishEffectResult,
  clearFighterSelection,
  onFighterClick,
  onCellClick,
} = useGameSession();

useEffectChoicePause({ view, finish: finishEffectChoice });
useEffectResultPause({ view, finish: finishEffectResult });

// Фон экрана — выбор игрока (настройки): кадр с сервера слоем под доской, пока списка нет — подложка
// `bg-table`. Тон фона уходит в общий `screenTone`, по нему доска красит обводки поля.
const { background } = useScreenBackground();

const anyModalOpen = isAnyModalOpen();
const revealOpen = effectRevealShown();
const battleHintsOpen = battleRevealHints();
// варианты свойства печатаются в окне подсказок битвы — отдельная панель их не дублирует
const hintOptionsOpen = computed(
  () =>
    battleHintsOpen.value &&
    (choiceEntries.value?.length ?? 0) > (choiceCards.value?.length ?? 0),
);
const { request: confirmRequest } = useConfirm();
// Подтверждение сброса карты ради бонуса оставляет руку на виду: карта остаётся выдвинутой.
const keepHandForConfirm = computed(() => confirmRequest.value?.keepHand === true);
const handShown = computed(
  () => !compact.value && (!anyModalOpen.value || keepHandForConfirm.value),
);

const railsShown = computed(() =>
  railShown({ compact: compact.value, modalOpen: anyModalOpen.value }),
);

const limitSeconds = setting => Math.max(0, Number(view.value?.settings?.[setting] ?? 0));
const limitLabel = seconds => (seconds >= 60 ? `${Math.round(seconds / 60)} мин` : `${seconds} с`);

const actionLimitSeconds = computed(() => limitSeconds('actionLimit'));
const placementLimitSeconds = computed(() => limitSeconds('placementLimit'));

const playClock = useClock({ key: 'party:play', mode: 'up' });
const placementClock = useClock({
  key: 'party:placement',
  mode: 'down',
  limit: () => placementLimitSeconds.value * 1000,
  onExpire: () => {
    if (isPlacement.value) resignByTimeout(true);
  },
});
const actionClock = useClock({
  mode: 'down',
  limit: () => actionLimitSeconds.value * 1000,
  onExpire: () => resignByTimeout(false),
});

watch(
  isPlacement,
  placement => {
    if (placement) {
      ensureClock('party:placement');
      return;
    }
    ensureClock('party:play');
    placementClock.stop();
  },
  { immediate: true },
);

watch(
  () => [steps.value, actingPlayerId.value, isGameOver.value, revealOpen.value],
  () => {
    if (isGameOver.value || !isHumanSeat(actingPlayerId.value) || revealOpen.value) {
      actionClock.stop();
      return;
    }
    actionClock.restart();
  },
  { immediate: true },
);

// партия кончилась — часы стоят: время партии фиксируется в момент завершения, а не тикает на итогах
watch(
  isGameOver,
  over => {
    if (!over) return;
    playClock.stop();
    placementClock.stop();
    actionClock.stop();
  },
  { immediate: true },
);

const stageTime = computed(() =>
  stageClockLabel({
    placement: isPlacement.value,
    placementMs: placementClock.elapsed.value,
    playMs: playClock.elapsed.value,
  }),
);

const activeLimitClock = computed(() => (isPlacement.value ? placementClock : actionClock));
const activeLimitSeconds = computed(() =>
  isPlacement.value ? placementLimitSeconds.value : actionLimitSeconds.value,
);
const activeLimitLabel = computed(() => limitLabel(activeLimitSeconds.value));
const activeLimitExpired = computed(
  () => activeLimitSeconds.value > 0 && activeLimitClock.value.expired.value,
);
const activeLimitText = computed(
  () =>
    `${isPlacement.value ? 'Расстановка' : 'На действие'}: ${activeLimitClock.value.label.value} из ${activeLimitLabel.value}`,
);
const activeLimitExpiredText = computed(() =>
  isPlacement.value
    ? HINTS.client.placementExpired({ limit: activeLimitLabel.value })
    : HINTS.client.timerExpired({ limit: activeLimitLabel.value }),
);

const round = computed(() => Number(view.value?.round) || 1);
const stageLabel = computed(() => (isPlacement.value ? 'Расстановка' : `Раунд ${round.value}`));

useSeoTitle(() => (isPlacement.value ? 'Расстановка' : 'Партия'));

const { aiThinking } = useGameAi();

const boardWaitingForAi = computed(() => aiThinking.value && !isPlacement.value);
// выбор вариантов эффекта важнее «Компьютер думает…»: его читают все, пока идёт пауза
const hintWaitingForAi = computed(
  () => boardWaitingForAi.value && !effectChoiceAwaiting.value && !effectResultAwaiting.value,
);
const { hint: gameHint } = useGameHint({
  error,
  aiThinking: hintWaitingForAi,
  hint,
  pending,
});

const hintText = computed(() => (compact.value ? '' : (gameHint.value?.text ?? '')));
const hintTone = computed(() =>
  effectResultAwaiting.value ? 'damage' : (gameHint.value?.tone ?? ''),
);

const boardReady = computed(
  () => !aiThinking.value && (boardInteractive.value || isPlacement.value),
);

// Окна итогов: «Вы проиграли» (мои герои выбыли, партия идёт) и итог партии. Кнопки «Смотреть партию»
// и «Выйти» — единственный выход из них: оверлей и Esc окно не закрывают (`useGameOver`)
const { kind, results, defeatHero, defeatReason, winner, canWatch, watchGame, close } =
  useGameOver();

const resultsDuration = ref(0);
watch(
  kind,
  value => {
    if (value === WINDOWS.defeat) resultsDuration.value = playClock.elapsed.value;
  },
  { immediate: true },
);
const resultsDurationMs = computed(() =>
  kind.value === WINDOWS.defeat ? resultsDuration.value : playClock.elapsed.value,
);

const allIds = computed(() => (results.value?.players ?? []).map(entry => entry.playerId));

const resultIds = computed(() => ['total', ...allIds.value]);

const onLeaveGame = async () => {
  close();
  await navigateTo('/');
};

const onScreenClick = event => {
  if (event?.target?.closest?.('[data-board], [data-keep-selection]')) return;
  clearFighterSelection();
};

onMounted(() => document.addEventListener('click', onScreenClick));
onBeforeUnmount(() => document.removeEventListener('click', onScreenClick));
</script>
