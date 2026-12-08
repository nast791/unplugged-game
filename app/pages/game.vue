<template>
  <section class="bg-table text-ink relative h-full min-h-0 overflow-hidden">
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
      :fit-units="64"
      @select-node="onCellClick"
      @select-fighter="onFighterClick"
    />

    <HintsWindow :text="hintText" :tone="gameHint?.tone ?? ''" />

    <div class="pointer-events-none absolute top-12 left-14 z-30 flex items-center gap-8">
      <NuxtLink to="/" class="pointer-events-auto inline-flex" aria-label="UnPlugged — на главную">
        <BrandLogo class="h-28 w-auto" />
      </NuxtLink>
    </div>

    <div
      class="pointer-events-none absolute inset-x-0 top-88 z-20 flex flex-col items-center gap-8 px-24"
    >
      <ChoicePanel class="pointer-events-auto" />
    </div>

    <TopActions :compact="compact" @toggle-view="toggleCompact" />

    <div class="pointer-events-none absolute top-70 right-14 z-20 flex flex-col items-end gap-6">
      <StatusPlaque :stage="stageLabel" :counter="stageTime" />

      <LimitPlaque
        :visible="activeLimitSeconds > 0"
        :expired="activeLimitExpired"
        :text="activeLimitExpired ? activeLimitExpiredText : activeLimitText"
      />
    </div>

    <div class="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-24">
      <BattleWindow />
    </div>

    <HeroRail v-if="railsShown" />

    <HandFan v-if="!compact && !anyModalOpen" />

    <div
      v-if="isPlacement && !anyModalOpen"
      class="pointer-events-none absolute right-12 bottom-205 z-20 flex"
    >
      <PlacementTray class="pointer-events-auto" />
    </div>

    <HandWindow />
    <DeckWindow />
    <DiscardWindow />

    <HeroDetailsModal />

    <ProfileModal />

    <SettingsModal />

    <ConfirmModal />

    <DefeatModal
      :open="kind === WINDOWS.defeat || kind === WINDOWS.defeatFinal"
      :results="results"
      :ids="defeatIds"
      :hero="defeatHero"
      :winner="winner"
      :timeout="defeatReason === 'timeout'"
      :finished="kind === WINDOWS.defeatFinal"
      :can-watch="canWatch"
      @watch="watchGame"
      @leave="onLeaveGame"
    />

    <GameOverModal
      :open="kind === WINDOWS.final"
      :results="finalResults"
      :ids="finalIds"
      :winner="winner"
      @leave="onLeaveGame"
    />

    <GameMenu />
  </section>
</template>

<script setup>
import { HINTS } from '#shared/constants/hints.js';
import { LIMITS } from '#shared/constants/tuning.js';
import APicture from '~/components/atoms/APicture.vue';
import ChoicePanel from '~/components/molecules/game/cards/ChoicePanel.vue';
import DeckWindow from '~/components/molecules/game/cards/DeckWindow.vue';
import DiscardWindow from '~/components/molecules/game/cards/DiscardWindow.vue';
import HandWindow from '~/components/molecules/game/cards/HandWindow.vue';
import LimitPlaque from '~/components/molecules/game/controls/LimitPlaque.vue';
import StatusPlaque from '~/components/molecules/game/controls/StatusPlaque.vue';
import PlacementTray from '~/components/molecules/game/heroes/PlacementTray.vue';
import BattleWindow from '~/components/organisms/game/BattleWindow.vue';
import GameBoard from '~/components/organisms/game/Board.vue';
import HandFan from '~/components/organisms/game/HandFan.vue';
import HeroRail from '~/components/organisms/game/HeroRail.vue';
import HintsWindow from '~/components/organisms/game/HintsWindow.vue';
import TopActions from '~/components/organisms/game/TopActions.vue';
import ConfirmModal from '~/components/organisms/modals/ConfirmModal.vue';
import DefeatModal from '~/components/organisms/modals/DefeatModal.vue';
import GameMenu from '~/components/organisms/modals/GameMenu.vue';
import GameOverModal from '~/components/organisms/modals/GameOverModal.vue';
import HeroDetailsModal from '~/components/organisms/modals/HeroDetailsModal.vue';
import ProfileModal from '~/components/organisms/modals/ProfileModal.vue';
import SettingsModal from '~/components/organisms/modals/SettingsModal.vue';
import { useGameAi } from '~/composables/game/useGameAi.js';
import { railShown, stageClockLabel } from '~/composables/game/useGameHelpers.js';
import { useGameHint } from '~/composables/game/useGameHint.js';
import { WINDOWS, useGameOver } from '~/composables/game/useGameOver.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { useGameView } from '~/composables/game/useGameView.js';
import { ensureClock, useClock } from '~/composables/ui/useClock.js';
import { isAnyModalOpen } from '~/composables/ui/useModal.js';
import { useScreenBackground } from '~/composables/ui/useScreenBackground.js';
import { useSeoTitle } from '~/composables/ui/useSeoTitle';
import BrandLogo from '~/svg/brand/logo.svg';

const route = useRoute();
const { bootstrap, clear, gameId } = useGameView();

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
  keepPartyAlive();
  partyTouch = setInterval(keepPartyAlive, LIMITS.partyTouch);
});

onUnmounted(() => clearInterval(partyTouch));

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
  clearFighterSelection,
  onFighterClick,
  onCellClick,
} = useGameSession();

// Фон экрана — выбор игрока (настройки): кадр с сервера слоем под доской, пока списка нет — подложка
// `bg-table`. Тон фона уходит в общий `screenTone`, по нему доска красит обводки поля.
const { background } = useScreenBackground();

const anyModalOpen = isAnyModalOpen();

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
  () => [steps.value, actingPlayerId.value, isGameOver.value],
  () => {
    if (isGameOver.value || !isHumanSeat(actingPlayerId.value)) {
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
const { hint: gameHint } = useGameHint({
  error,
  aiThinking: boardWaitingForAi,
  hint,
  pending,
});

const hintText = computed(() => (compact.value ? '' : (gameHint.value?.text ?? '')));

const boardReady = computed(
  () => !aiThinking.value && (boardInteractive.value || isPlacement.value),
);

// Окна итогов: «Вы проиграли» (мои герои выбыли, партия идёт) и итог партии. Кнопки «Смотреть партию»
// и «Выйти» — единственный выход из них: оверлей и Esc окно не закрывают (`useGameOver`)
const {
  kind,
  results,
  finalResults,
  myIds,
  defeatHero,
  defeatReason,
  winner,
  canWatch,
  watchGame,
  close,
} = useGameOver();

const allIds = computed(() => (finalResults.value?.players ?? []).map(entry => entry.playerId));

// в окне поражения — только мои герои, в варианте «поражение = конец партии» — общая вкладка и все
const defeatIds = computed(() =>
  kind.value === WINDOWS.defeatFinal ? ['total', ...allIds.value] : myIds.value,
);

const finalIds = computed(() => ['total', ...allIds.value]);

const onLeaveGame = async () => {
  close();
  await navigateTo('/');
};

const onScreenClick = event => {
  if (event?.target?.closest?.('[data-board]')) return;
  clearFighterSelection();
};

onMounted(() => document.addEventListener('click', onScreenClick));
onBeforeUnmount(() => document.removeEventListener('click', onScreenClick));
</script>
