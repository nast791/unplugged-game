<template>
  <Teleport to="body">
    <div
      v-if="visible && shown"
      data-keep-selection
      class="pointer-events-auto fixed inset-0 z-[98] flex items-center justify-center"
      :style="{ zIndex: 98 }"
      @click.self="skip"
    >
      <div
        data-effect-reveal
        class="pointer-events-auto relative h-300 w-200"
        :style="cardStyle"
      >
        <div class="absolute inset-0" :style="flipStyle">
          <div
            data-effect-back
            class="rounded-8 bg-surface-2 absolute inset-0 overflow-hidden"
            :style="backStyle"
            aria-hidden="true"
          >
            <APicture v-if="cardBack" provider="none" :src="cardBack" alt="" class="size-full" />
          </div>

          <div data-effect-front class="absolute inset-0" :style="frontStyle">
            <Card
              :card="shown.card"
              mode="hand"
              :tone="`card-${shown.card.type}`"
              :boost="shown.kind === 'discard'"
            />
          </div>
        </div>
      </div>

      <HintsWindow
        v-if="shown.kind === 'discard' && hintShown"
        :text="discardHint"
        class="z-30"
      />

      <GrainDissolveFilter
        id="effect-card-dissolve"
        :slope="DISSOLVE_SLOPE"
        :intercept="dissolveIntercept"
      />
    </div>
  </Teleport>
</template>

<script setup>
// Разыгранная эффектная карта или сброс карты на усиление перемещения
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue';
import APicture from '~/components/atoms/APicture.vue';
import Card from '~/components/cards/Card.vue';
import GrainDissolveFilter from '~/components/cards/GrainDissolveFilter.vue';
import HintsWindow from '~/components/game/HintsWindow.vue';
import { useHeroArt, useHeroPacks } from '~/composables/api/heroes.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { HINTS } from '#shared/constants/hints.js';
import {
  setEffectRevealMounted,
  setEffectRevealShown,
  takeEffectRevealSource,
} from '~/composables/game/useEffectReveal.js';
import { useSettings } from '~/composables/settings/useSettings.js';
import { MODAL_LAYER } from '~/composables/ui/useModal.js';

provide(MODAL_LAYER, true);

const {
  effectReveal,
  discardReveal,
  players,
  you,
  finishEffectReveal,
  finishDiscardReveal,
} = useGameSession();
const { load, heroPack } = useHeroPacks();
const { nameOf: heroNameOf } = useHeroArt();
const { duration } = useSettings();

load();

const CARD_WIDTH = 200;
const CARD_HEIGHT = 300;
const PRESENTATION_SCALE = 1.3;
const DISSOLVE_SLOPE = 12;

const visible = ref(false);
const shown = ref(null);
const flying = ref(false);
const flight = ref(null);
const flipped = ref(false);
const hintShown = ref(false);
const dissolving = ref(false);
const dissolveProgress = ref(0);

const queue = [];
let seenSeq = Number(effectReveal.value?.seq) || 0;
let seenDiscardSeq = Number(discardReveal.value?.seq) || 0;
let busy = false;
let disposed = false;
let runId = 0;
let skipRequested = false;
const skipListeners = new Set();

const owner = computed(
  () =>
    (players.value ?? []).find(player => String(player.id) === String(shown.value?.playerId)) ??
    null,
);
const cardBack = computed(
  () => heroPack(owner.value?.heroId ?? shown.value?.playerId)?.cardBack ?? '',
);
const ownerColor = computed(() => String(owner.value?.color ?? ''));
const ownerName = computed(
  () =>
    heroNameOf(owner.value?.heroId) ||
    String(owner.value?.name ?? owner.value?.id ?? '') ||
    'Игрок',
);
const discardHint = computed(() =>
  HINTS.client.discardBonus({
    name: ownerName.value,
    card: shown.value?.card?.title,
    bonus: shown.value?.bonus ?? shown.value?.card?.bonus,
  }),
);

const wait = ms =>
  new Promise(resolve => {
    let timer = null;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (timer != null) clearTimeout(timer);
      skipListeners.delete(finish);
      resolve();
    };
    timer = setTimeout(finish, ms);
    skipListeners.add(finish);
  });

// Растворение — не общий opacity: шумовой фильтр гасит карту зернами по порогу прогресса.
const animateDissolve = ms =>
  new Promise(resolve => {
    let frame = null;
    let done = false;
    const start = performance.now();
    const finish = () => {
      if (done) return;
      done = true;
      if (frame != null) cancelAnimationFrame(frame);
      frame = null;
      skipListeners.delete(finish);
      resolve();
    };
    const tick = now => {
      if (done) return;
      if (skipRequested) {
        finish();
        return;
      }
      const progress = Math.min(1, (now - start) / Math.max(1, ms));
      dissolveProgress.value = progress;
      if (progress >= 1) {
        finish();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    skipListeners.add(finish);
    frame = requestAnimationFrame(tick);
  });

const flightOffset = rect => {
  if (typeof window === 'undefined') return null;
  const width = Number(rect?.width) || 0;
  const height = Number(rect?.height) || 0;
  if (!width && !height) return null;
  const sourceX = Number(rect.left) + width / 2;
  const sourceY = Number(rect.top) + height / 2;
  const rawScale = width ? width / CARD_WIDTH : height / CARD_HEIGHT;
  return {
    x: sourceX - window.innerWidth / 2,
    y: sourceY - window.innerHeight / 2,
    scale: Math.min(PRESENTATION_SCALE, Math.max(0.5, rawScale)),
  };
};

const fallbackSource = () => ({
  left: window.innerWidth - CARD_WIDTH - 80,
  top: window.innerHeight - 320,
  width: CARD_WIDTH,
  height: CARD_HEIGHT,
});

const flightStyle = computed(() => {
  if (!flying.value || !flight.value) return {};
  const { x, y, scale } = flight.value;
  return {
    '--effect-fly-x': `${x}px`,
    '--effect-fly-y': `${y}px`,
    '--effect-fly-scale': String(scale),
    '--effect-card-scale': String(PRESENTATION_SCALE),
    transform: `translate(${x}px, ${y}px) scale(${scale})`,
    animation: `effect-card-flight ${duration('effectRevealFlight')}ms cubic-bezier(0.2, 0.8, 0.2, 1) both`,
  };
});

const dissolveIntercept = computed(
  () => 1 - dissolveProgress.value * (DISSOLVE_SLOPE + 1),
);

const dissolveStyle = computed(() =>
  dissolving.value ? { filter: 'url(#effect-card-dissolve)' } : null,
);

const cardStyle = computed(() => [
  { perspective: '1000px' },
  flying.value ? null : { transform: `scale(${PRESENTATION_SCALE})` },
  flightStyle.value,
  dissolveStyle.value,
]);

const flipStyle = computed(() => ({
  transform: flipped.value ? 'rotateY(0deg)' : 'rotateY(180deg)',
  transformStyle: 'preserve-3d',
  transition: `transform ${duration('effectRevealFlip')}ms ease`,
}));

const backStyle = computed(() => ({
  backfaceVisibility: 'hidden',
  WebkitBackfaceVisibility: 'hidden',
  transform: 'rotateY(180deg)',
  pointerEvents: 'none',
  ...(cardBack.value || !ownerColor.value ? {} : { backgroundColor: ownerColor.value }),
}));

const frontStyle = computed(() => ({
  backfaceVisibility: 'hidden',
  WebkitBackfaceVisibility: 'hidden',
  pointerEvents: flipped.value ? 'auto' : 'none',
}));

const isCurrent = value => !disposed && value === runId;

const hideCard = async () => {
  visible.value = false;
  shown.value = null;
  flight.value = null;
  flying.value = false;
  hintShown.value = false;
  dissolving.value = false;
  dissolveProgress.value = 0;
  await nextTick();
};

const stopIfSkipped = async current => {
  if (!isCurrent(current)) return true;
  if (!skipRequested) return false;
  await hideCard();
  return true;
};

// Клик по свободной области экрана завершает текущий показ и сразу применяет свойства карты.
const skip = () => {
  if (disposed || !visible.value || !shown.value) return;
  skipRequested = true;
  for (const finish of [...skipListeners]) finish();
};

const play = async reveal => {
  const current = (runId += 1);
  const isDiscard = reveal.kind === 'discard';
  skipRequested = false;
  let offset = flightOffset(takeEffectRevealSource(reveal.card));
  if (!offset && typeof window !== 'undefined' && String(reveal.playerId) === String(you.value)) {
    offset = flightOffset(fallbackSource());
  }
  flight.value = offset;
  flying.value = Boolean(flight.value);
  shown.value = reveal;
  flipped.value = false;
  hintShown.value = false;
  dissolving.value = false;
  dissolveProgress.value = 0;
  visible.value = true;
  await nextTick();
  if (await stopIfSkipped(current)) return;

  if (flying.value) {
    await wait(duration('effectRevealFlight'));
    if (await stopIfSkipped(current)) return;
  }
  await wait(duration('effectRevealPause'));
  if (await stopIfSkipped(current)) return;

  flipped.value = true;
  await wait(duration('effectRevealFlip'));
  if (await stopIfSkipped(current)) return;
  if (isDiscard) hintShown.value = true;
  await wait(duration(isDiscard ? 'discardRevealHold' : 'effectRevealHold'));
  if (await stopIfSkipped(current)) return;

  dissolveProgress.value = 0;
  dissolving.value = true;
  await animateDissolve(duration(isDiscard ? 'battleCardDissolve' : 'effectRevealDissolve'));
  if (await stopIfSkipped(current)) return;

  await hideCard();
};

const drain = async () => {
  if (busy) return;
  busy = true;
  setEffectRevealShown(true);
  try {
    while (!disposed && queue.length) {
      const reveal = queue.shift();
      await play(reveal);
      if (!disposed && reveal?.awaiting === true) {
        if (reveal.kind === 'discard') await finishDiscardReveal(reveal);
        else await finishEffectReveal(reveal);
      }
    }
  } finally {
    setEffectRevealShown(false);
    busy = false;
  }
};

watch(
  () => effectReveal.value?.seq,
  seq => {
    const next = Number(seq) || 0;
    if (next <= seenSeq) return;
    seenSeq = next;
    if (!effectReveal.value?.card || effectReveal.value.awaiting !== true) return;
    queue.push({ ...effectReveal.value, kind: 'effect' });
    void drain();
  },
  { flush: 'sync' },
);

watch(
  () => discardReveal.value?.seq,
  seq => {
    const next = Number(seq) || 0;
    if (next <= seenDiscardSeq) return;
    seenDiscardSeq = next;
    if (!discardReveal.value?.card || discardReveal.value.awaiting !== true) return;
    queue.push({ ...discardReveal.value, kind: 'discard' });
    void drain();
  },
  { flush: 'sync' },
);

onMounted(() => {
  setEffectRevealMounted(true);
  // Перезагрузка посреди показа карты: доигрываем её и применяем свойства.
  if (effectReveal.value?.card && effectReveal.value.awaiting === true) {
    queue.push({ ...effectReveal.value, kind: 'effect' });
    void drain();
  }
  if (discardReveal.value?.card && discardReveal.value.awaiting === true) {
    queue.push({ ...discardReveal.value, kind: 'discard' });
    void drain();
  }
});

onBeforeUnmount(() => {
  disposed = true;
  runId += 1;
  for (const finish of [...skipListeners]) finish();
  queue.length = 0;
  visible.value = false;
  setEffectRevealMounted(false);
  setEffectRevealShown(false);
});
</script>
