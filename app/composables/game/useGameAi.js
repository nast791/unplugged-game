import { computed, nextTick, ref, watch } from 'vue';
import { soleHumanPlayerIds } from '#shared/helpers/combat.js';
import { LIMITS, TIMEOUTS } from '#shared/constants/tuning.js';
import { ANIMATION_DURATIONS } from '~/constants/animation.js';
import { useGameView } from '~/composables/game/useGameView.js';
import { effectRevealMounted, waitForEffectReveal } from '~/composables/game/useEffectReveal.js';
import { battleResultShown } from '~/composables/battle/useBattleGate.js';
import { battleRevealMounted } from '~/composables/battle/useBattleRevealGate.js';
import { gameOverOpen } from '~/composables/results/useGameOverState.js';
import { useSettings } from '~/composables/settings/useSettings.js';

export const AI_TIME_MS = TIMEOUTS.aiThink;
export const AI_PAUSE_MS = ANIMATION_DURATIONS.aiPause;
export const AI_MAX_STEPS = LIMITS.aiMaxSteps;

/**
 * Сколько ещё окно битвы должно висеть, чтобы его успели прочитать (мс): в бою без людей компьютер
 * закрывает бой своим `UI_CLOSE_BATTLE` и раньше, чем через `TIMEOUTS.botBattleRead` с момента показа,
 * не жмёт. Иначе бой ботов мелькал, и раскрытые карты прочитать было нельзя (замечание владельца, партия
 * `game_mwrtj2an_lexnri`). В бою, где играет человек, компьютер не закрывает ничего — ждёт его.
 */
export const battleReadLeft = (shownAt, now = Date.now(), readMs = TIMEOUTS.botBattleRead) =>
  shownAt == null ? 0 : Math.max(0, readMs - (now - shownAt));

let botPromise = null;

export const loadBot = () => {
  botPromise ??= import('../../../bot/play/ai.js');
  return botPromise;
};

export const nextAiMove = async (state, { timeMs = AI_TIME_MS, overrides } = {}) => {
  const { aiStep } = await loadBot();
  return aiStep(state, { timeMs, overrides });
};

export const nextMoveFor = async (state, playerId, { timeMs = AI_TIME_MS, overrides } = {}) => {
  const { think } = await loadBot();
  return { playerId: String(playerId), ...think(state, playerId, { timeMs, overrides }) };
};

export const pendingAiPlacer = async state => {
  const { pendingPlacementAi } = await loadBot();
  return pendingPlacementAi(state);
};

export const runAiCycle = async (state, apply, options = {}) => {
  const {
    timeMs = AI_TIME_MS,
    pauseMs = AI_PAUSE_MS,
    overrides,
    onMove = null,
    onStall = null,
    stopWhen = null,
    sync = null,
    maxSteps = AI_MAX_STEPS,
  } = options;
  let current = state;

  for (let step = 0; step < maxSteps; step += 1) {
    if (current == null) return null;
    // Пока карта эффекта на экране, её свойства ещё не применены — ход не считаем.
    await waitForEffectReveal();
    // Анимация могла применить свойства карты отдельным действием — цикл берёт свежее состояние.
    if (typeof sync === 'function') current = sync() ?? current;
    // Пауза «снаружи»: пока на экране окно итогов, компьютер не ходит — цикл продолжится, когда
    // игрок выберет «Смотреть партию» или уйдёт в лобби (`app/composables/results/useGameOver.js`)
    if (stopWhen != null && stopWhen()) return current;

    const placer = await pendingAiPlacer(current);
    const move =
      placer == null
        ? await nextAiMove(current, { timeMs, overrides })
        : await nextMoveFor(current, placer, { timeMs, overrides });

    if (move == null) return current;
    if (move.action == null) {
      if (placer != null) return current;
      if (onStall) onStall(move);
      return current;
    }

    if (onMove) onMove(move);
    current = await apply(move);
    if (pauseMs > 0) await new Promise(resolve => setTimeout(resolve, pauseMs));
  }

  return current;
};

// Итог битвы убирает игрок, а не таймер: пока окно его показывает, компьютер новых действий не шлёт
export const waitForBattleResult = () => {
  const shown = battleResultShown();
  if (!shown.value) return Promise.resolve();

  return new Promise(resolve => {
    const stop = watch(shown, open => {
      if (open) return;
      stop();
      resolve();
    });
  });
};

/** Пока выбор вариантов эффекта показан всем на паузе, компьютер ждёт его применения. */
export const waitForEffectChoice = hostState => {
  if (hostState.value?.effect?.awaitingChoice !== true) return Promise.resolve();

  return new Promise(resolve => {
    const stop = watch(
      () => hostState.value?.effect?.awaitingChoice === true,
      waiting => {
        if (waiting) return;
        stop();
        resolve();
      },
    );
  });
};

/** Пока урон эффекта показан всем на паузе, компьютер ждёт, пока страница его дочитает. */
export const waitForEffectResult = hostState => {
  if (hostState.value?.effect?.awaitingResult !== true) return Promise.resolve();

  return new Promise(resolve => {
    const stop = watch(
      () => hostState.value?.effect?.awaitingResult === true,
      waiting => {
        if (waiting) return;
        stop();
        resolve();
      },
    );
  });
};

/** Сторона битвы, за которой сидит человек: id сторон из `awaitingBattleClose`. */
export const battleSidesOf = pending => {
  if (pending == null) return [];
  return [pending.attackerPlayerId, pending.defenderPlayerId].filter(id => id != null).map(String);
};

/**
 * Бой закрывает живой человек — компьютер `UI_CLOSE_BATTLE` в таком бою не шлёт: иначе окно с итогом
 * пропадало само, не давая прочитать карты и свойства, а счётчик действий обнулялся у игрока за спиной
 * (просьба владельца). Место компьютера в проекции подписано `control: 'ai'` — по нему и отличаем.
 *
 * В партии «один человек против ботов» человек закрывает и бой двух компьютеров: у единственного
 * аккаунта-человека может быть несколько мест (героев) — считаем владельцев, а не места
 * (просьба владельца, m-п.2).
 */
export const battleClosesByHuman = (pending, players = []) => {
  if (pending == null) return false;
  if (soleHumanPlayerIds(players).length > 0) return true;

  const seats = battleSidesOf(pending);
  if (seats.length === 0) return false;

  return seats.some(id => {
    const seat = (players ?? []).find(player => String(player?.id) === String(id));
    return String(seat?.control ?? 'human') !== 'ai';
  });
};

/** Ждём, пока человек закроет бой своим «Закрыть»: окно в его руках, таймера у него нет. */
export const waitForBattleClose = hostState => {
  if (hostState.value?.awaitingBattleClose == null) return Promise.resolve();

  return new Promise(resolve => {
    const stop = watch(
      () => hostState.value?.awaitingBattleClose ?? null,
      pending => {
        if (pending != null) return;
        stop();
        resolve();
      },
    );
  });
};

export const useGameAi = () => {
  const { hostState, view, sendAction } = useGameView();
  const { duration } = useSettings();

  const aiThinking = ref(false);
  const aiIterations = ref(0);
  const aiError = ref('');
  let running = false;
  // Когда итог битвы появился на экране: компьютер не закрывает бой раньше `botBattleRead`, иначе окно
  // мелькало и прочитать раскрытые карты было нельзя (замечание владельца, партия `game_mwrtj2an_lexnri`)
  let battleShownAt = null;

  watch(
    () => hostState.value?.awaitingBattleClose ?? null,
    pending => {
      battleShownAt = pending == null ? null : Date.now();
    },
    { immediate: true },
  );

  const aiSeats = computed(() =>
    (view.value?.settings?.heroes ?? [])
      .filter(slot => String(slot.control) === 'ai')
      .map(slot => String(slot.heroId)),
  );
  const isVsAi = computed(() => aiSeats.value.length > 0);

  const playAiCycle = async () => {
    if (running || !isVsAi.value || !hostState.value) return;
    running = true;
    aiError.value = '';

    try {
      await runAiCycle(
        hostState.value,
        async move => {
          await waitForBattleResult();
          await waitForEffectChoice(hostState);
          await waitForEffectResult(hostState);
          // Бой закрывает компьютер — но только там, где людей нет: сначала даём дочитать окно,
          // потом жмём «Закрыть». Бой с живым игроком (и любой бой в партии «один человек против
          // ботов») ждёт его самого: компьютер просто ждёт, пока окно закроют, и дальше считает ход
          // из свежего состояния (просьба владельца)
          if (String(move.action?.type) === 'UI_CLOSE_BATTLE') {
            if (battleClosesByHuman(hostState.value?.awaitingBattleClose, view.value?.players)) {
              await waitForBattleClose(hostState);
            } else {
              const left = battleReadLeft(battleShownAt);
              if (left > 0) await new Promise(resolve => setTimeout(resolve, left));
            }
            // человек (или таймер) уже закрыл бой — решение устарело, цикл пойдёт от свежего состояния
            if (hostState.value?.awaitingBattleClose == null) return hostState.value;
          }
          await waitForEffectReveal();
          const action = { ...move.action, playerId: move.playerId };
          if (
            action.type === 'PICK' &&
            action.kind === 'card' &&
            effectRevealMounted().value === true
          ) {
            action.reveal = true;
          }
          const battleDefense =
            battleRevealMounted().value === true &&
            hostState.value?.combat?.stage === 'defense' &&
            !hostState.value?.targeting &&
            !hostState.value?.movement &&
            !hostState.value?.combat?.choice;
          if (
            battleDefense &&
            (action.type === 'UI_OK' || (action.type === 'PICK' && action.kind === 'card'))
          ) {
            action.reveal = true;
          }
          await sendAction(action);
          // Свойства эффекта применяются уже после анимации: дожидаемся её и отдаём циклу свежее состояние.
          if (action.reveal === true) await waitForEffectReveal();
          // выбор вариантов эффекта показан на паузе: ждём, пока страница его дочитает и применит
          await waitForEffectChoice(hostState);
          await waitForEffectResult(hostState);
          await nextTick();
          return hostState.value;
        },
        {
          timeMs: AI_TIME_MS,
          pauseMs: duration('aiPause'),
          sync: () => hostState.value,
          onMove: move => {
            aiThinking.value = true;
            aiIterations.value = move.iterations ?? 0;
          },
          onStall: move =>
            (aiError.value = `компьютер (${move.playerId}) не нашёл хода — похоже на тупик в правилах`),
          stopWhen: () => gameOverOpen(),
        },
      );
    } catch (err) {
      aiError.value = err instanceof Error ? err.message : String(err);
    } finally {
      aiThinking.value = false;
      running = false;
    }
  };

  // Старт после монтирования: к этому моменту карта эффекта уже умеет показать анимацию.
  const scheduleAiCycle = () => void nextTick().then(() => playAiCycle());
  watch(hostState, scheduleAiCycle, { immediate: true });

  // окно итогов закрыли («Смотреть партию») — компьютер продолжает партию сам
  watch(
    () => gameOverOpen(),
    open => {
      if (!open) void playAiCycle();
    },
  );

  return { aiThinking, aiIterations, aiError, aiSeats, isVsAi, playAiCycle };
};

export default useGameAi;
