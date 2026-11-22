<template>
  <GameScreen
    :hint-text="hintText"
    :hint-tone="gameHint?.tone ?? ''"
    :hint-notice="hintNotice"
    :stage-label="stageLabel"
    :stage-time="stageTime"
    :limit-visible="activeLimitSeconds > 0"
    :limit-expired="activeLimitExpired"
    :limit-text="activeLimitExpired ? activeLimitExpiredText : activeLimitText"
    :compact="compact"
    :board-interactive="boardReady"
    @toggle-view="toggleCompact"
  />
</template>

<script setup>
import { HINTS } from '#shared/constants/hints.js';
import { LIMITS } from '#shared/constants/tuning.js';
import GameScreen from '~/components/organisms/game/GameScreen.vue';
import { persistentEffectsOf } from '#shared/constants/effects.js';
import { ensureClock, useClock } from '~/composables/ui/useClock.js';
import { useGameAi } from '~/composables/game/useGameAi.js';
import { stageClockLabel } from '~/composables/game/useGameHelpers.js';
import { useGameHint } from '~/composables/game/useGameHint.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { useGameView } from '~/composables/game/useGameView.js';
import { useSeoTitle } from '~/composables/ui/useSeoTitle';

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
  me,
  clearFighterSelection,
} = useGameSession();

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
// «Важно!» — только про СВОИ постоянные эффекты (сниженный лимит руки): чужой эффект показан кругом
// у его гекса, а в подсказке за столом на четверых он был бы шумом
const myEffects = computed(() => persistentEffectsOf(me.value ?? null));
const { hint: gameHint } = useGameHint({
  error,
  aiThinking: boardWaitingForAi,
  hint,
  pending,
  effects: myEffects,
});

const hintText = computed(() => (compact.value ? '' : (gameHint.value?.text ?? '')));
const hintNotice = computed(() => (compact.value ? '' : (gameHint.value?.notice ?? '')));

const boardReady = computed(
  () => !aiThinking.value && (boardInteractive.value || isPlacement.value),
);

const onScreenClick = event => {
  if (event?.target?.closest?.('[data-board]')) return;
  clearFighterSelection();
};

onMounted(() => document.addEventListener('click', onScreenClick));
onBeforeUnmount(() => document.removeEventListener('click', onScreenClick));
</script>
