<template>
  <Teleport to="body">
    <div
      v-if="visible"
      data-battle-reveal
      class="pointer-events-none fixed inset-0 z-[65]"
      aria-label="Битва"
    >
      <div
        class="absolute inset-0"
        :class="cardsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'"
      >
        <div
          v-for="item in cards"
          v-show="item.visible"
          :key="item.side"
          class="battle-reveal-card absolute top-0 left-0 h-300 w-200"
          :style="slotStyle(item.side)"
        >
          <div class="relative size-full" :style="flipStyle">
            <div class="absolute inset-0" :style="backFaceStyle">
              <div
                class="rounded-8 relative size-full border border-transparent"
                :style="backFrameStyle(item.side)"
              >
                <div class="rounded-7 relative flex size-full overflow-hidden bg-[#14171d]">
                  <APicture
                    v-if="item.back"
                    provider="none"
                    :src="item.back"
                    alt=""
                    class="size-full"
                    :ui="{ picture_root: 'rounded-none bg-transparent' }"
                  />
                  <span
                    v-else
                    class="block size-full"
                    :style="{ backgroundColor: item.color || '#14171d' }"
                  />
                </div>
              </div>
            </div>

            <div class="absolute inset-0" :style="frontFaceStyle">
              <Card
                v-if="item.card"
                :card="item.card"
                mode="hand"
                :tone="item.tone"
                :value="valueOf(item.side)"
                :value-changed="changedOf(item.side)"
                @contextmenu.prevent="openZoom(item)"
              />
            </div>
          </div>
        </div>
      </div>

      <GrainDissolveFilter
        id="battle-card-dissolve"
        :slope="DISSOLVE_SLOPE"
        :intercept="dissolveIntercept"
      />

      <HintsWindow
        v-if="hintsActive"
        :lines="hintLines"
        :text="choiceOpen && !hintOptions.length ? (props.hint?.text ?? '') : ''"
        :tone="props.hint?.tone ?? 'hint'"
        class="z-30"
      >
        <div
          v-if="hintOptions.length"
          data-hint-choice
          class="flex flex-col gap-8"
        >
          <div class="hint-divider hint-divider--silver my-6" aria-hidden="true" />

          <ul class="flex flex-col gap-4">
            <li v-for="option in hintOptions" :key="option.id">
              <button
                type="button"
                class="flex w-full items-start gap-6 text-left disabled:cursor-not-allowed"
                :class="
                  option.disabled
                    ? 'text-dim'
                    : 'text-ink hover:text-gold-light cursor-pointer transition-colors'
                "
                :disabled="option.disabled"
                @click="onHintOptionClick(option.id)"
              >
                <Icon
                  :name="hintOptionMark(option)"
                  class="mt-[-1px] size-16 shrink-0"
                  :class="hintChoicePicked.includes(option.id) && 'text-success'"
                  aria-hidden="true"
                />

                <span class="text-15 leading-[1.1]">{{ option.text }}</span>
              </button>
            </li>
          </ul>

          <div class="flex justify-end">
            <AButton
              data-hint-choice-ok
              variant="gold"
              class="h-40 min-w-96 px-16 py-8 text-16"
              :disabled="!hintChoiceConfirmEnabled"
              @click="confirmHintOption"
            >
              ОК
            </AButton>
          </div>
        </div>
      </HintsWindow>

      <CardZoom
        v-if="zoomed"
        :card="zoomed.card"
        :tone="zoomed.tone"
        :value="valueOf(zoomed.side)"
        :value-changed="changedOf(zoomed.side)"
        :playable="true"
        :controls="false"
        @close="closeZoom"
      />
    </div>
  </Teleport>
</template>

<script setup>
// Показ битвы: карты в центре, свойства и урон — в окне подсказок
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import APicture from '~/components/atoms/APicture.vue';
import AButton from '~/components/atoms/AButton.vue';
import Card from '~/components/cards/Card.vue';
import CardZoom from '~/components/cards/CardZoom.vue';
import GrainDissolveFilter from '~/components/cards/GrainDissolveFilter.vue';
import HintsWindow from '~/components/game/HintsWindow.vue';
import { useHeroPacks } from '~/composables/api/heroes.js';
import { useBattleReveal } from '~/composables/battle/useBattleReveal.js';
import {
  battleRevealHints,
  setBattleRevealMounted,
} from '~/composables/battle/useBattleRevealGate.js';
import { takeEffectRevealSource } from '~/composables/game/useEffectReveal.js';
import { useSettings } from '~/composables/settings/useSettings.js';
import { FRAME_TONES, frameGlow } from '~/constants/frames.js';

const props = defineProps({
  hint: { type: Object, default: null },
  compact: { type: Boolean, default: false },
});

const CARD_WIDTH = 200;
const CARD_HEIGHT = 300;
const SCALE = 1.3;
const GAP = 24;
const HERO_CARD_SCALE = 0.9;
const HERO_CARD_LIFT = 60;
const DISSOLVE_SLOPE = 12;

const { duration } = useSettings();
const { load, heroPack } = useHeroPacks();
load();

const {
  visible,
  attackVisible,
  defenseVisible,
  facesShown,
  hintLines,
  cardsParked,
  cardsDissolving,
  dissolveProgress,
  sides,
  attackCard,
  defenseCard,
  values,
  valueChanged,
  choiceOpen,
  hintOptions,
  hintChoiceCount,
  hintChoicePicked,
  hintChoiceConfirmEnabled,
  onHintOptionClick,
  confirmHintOption,
} = useBattleReveal();

const cardsVisible = computed(() => !props.compact);

const hintOptionMark = option => {
  if ((hintChoicePicked?.value ?? []).includes(option.id)) return 'lucide:check';
  return hintChoiceCount?.value > 1 ? 'lucide:square' : 'lucide:circle';
};

const hintsActive = battleRevealHints();

const viewport = ref({
  width: typeof window === 'undefined' ? 0 : window.innerWidth,
  height: typeof window === 'undefined' ? 0 : window.innerHeight,
});

const pos = reactive({
  attacker: { x: 0, y: 0, scale: SCALE, settled: false },
  defender: { x: 0, y: 0, scale: SCALE, settled: false },
});
const flightTimers = { attacker: null, defender: null };

const unit = computed(() => {
  const width = viewport.value.width;
  if (!width) return 1;
  return width < 767 ? width / 360 : width / 1920;
});

const sideOf = side => sides.value.find(entry => entry.side === side) ?? null;
const cardOf = side => (side === 'attacker' ? attackCard.value : defenseCard.value);
const backOf = side => heroPack(sideOf(side)?.heroId)?.cardBack ?? '';
const isVisible = side => (side === 'attacker' ? attackVisible.value : defenseVisible.value);

const cards = computed(() => [
  {
    side: 'attacker',
    visible: attackVisible.value,
    card: attackCard.value,
    back: backOf('attacker'),
    color: sideOf('attacker')?.color || '',
    tone: 'attack',
  },
  {
    side: 'defender',
    visible: defenseVisible.value,
    card: defenseCard.value,
    back: backOf('defender'),
    color: sideOf('defender')?.color || '',
    tone: 'defense',
  },
]);

const zoomed = ref(null);
const openZoom = item => {
  if (!item?.card) return;
  zoomed.value = { card: item.card, tone: item.tone, side: item.side };
};
const closeZoom = () => {
  zoomed.value = null;
};

const baseSize = () => ({
  width: CARD_WIDTH * unit.value,
  height: CARD_HEIGHT * unit.value,
});

const finalPosition = side => {
  const centerX = viewport.value.width / 2;
  const centerY = viewport.value.height / 2;
  const offset = defenseVisible.value
    ? (CARD_WIDTH * unit.value * SCALE + GAP * unit.value) / 2
    : 0;
  return {
    x: side === 'attacker' ? centerX - offset : centerX + offset,
    y: centerY,
    scale: SCALE,
  };
};

/** Гекс героя, который разыграл карту: над ним карта и остаётся, пока идут свойства. */
const heroAnchorOf = side => {
  if (typeof document === 'undefined') return null;
  const playerId = sideOf(side)?.playerId;
  if (playerId == null) return null;
  const anchor = [...document.querySelectorAll('[data-hero-player]')].find(
    node => node.getAttribute('data-hero-player') === String(playerId),
  );
  if (!anchor) return null;
  const rect = anchor.getBoundingClientRect();
  const base = baseSize();
  const width = base.width * HERO_CARD_SCALE;
  const height = base.height * HERO_CARD_SCALE;
  return {
    x: rect.left + rect.width / 2,
    y: rect.top - HERO_CARD_LIFT * unit.value - height / 2,
    scale: HERO_CARD_SCALE,
  };
};

const restingPosition = side => {
  if (cardsParked.value) {
    const anchor = heroAnchorOf(side);
    if (anchor) return anchor;
  }
  return finalPosition(side);
};

const clearFlightTimer = side => {
  if (flightTimers[side] != null) {
    clearTimeout(flightTimers[side]);
    flightTimers[side] = null;
  }
};

const fallbackSource = side => {
  const base = baseSize();
  const left = side === 'attacker' ? 40 * unit.value : viewport.value.width - base.width - 40 * unit.value;
  return {
    left,
    top: viewport.value.height - base.height - 60 * unit.value,
    width: base.width,
    height: base.height,
  };
};

const startFlight = side => {
  clearFlightTimer(side);
  const card = cardOf(side);
  const base = baseSize();
  const source = (card ? takeEffectRevealSource(card) : null) ?? fallbackSource(side);
  const sourceWidth = Number(source.width) || base.width;
  const sourceHeight = Number(source.height) || base.height;
  pos[side] = {
    x: (Number(source.left) || 0) + sourceWidth / 2,
    y: (Number(source.top) || 0) + sourceHeight / 2,
    scale: Math.max(0.35, Math.min(SCALE, sourceHeight / Math.max(1, base.height))),
    settled: false,
  };

  void nextTick(() => {
    if (!isVisible(side)) return;
    requestAnimationFrame(() => {
      if (!isVisible(side)) return;
      Object.assign(pos[side], finalPosition(side));
      flightTimers[side] = setTimeout(() => {
        pos[side].settled = true;
        flightTimers[side] = null;
        Object.assign(pos[side], finalPosition(side));
      }, duration('effectRevealFlight'));
    });
  });
};

const moveSettled = side => {
  if (!isVisible(side) || !pos[side].settled) return;
  Object.assign(pos[side], restingPosition(side));
};

watch(cardsParked, parked => {
  if (!parked) return;
  for (const side of ['attacker', 'defender']) {
    if (!isVisible(side)) continue;
    const anchor = heroAnchorOf(side);
    if (!anchor) continue;
    clearFlightTimer(side);
    pos[side].settled = true;
    Object.assign(pos[side], anchor);
  }
});

watch(
  [attackVisible, defenseVisible],
  ([attack, defense], [previousAttack, previousDefense] = [false, false]) => {
    if (attack && !previousAttack) startFlight('attacker');
    if (defense && !previousDefense) startFlight('defender');
    if (defense && !previousDefense) moveSettled('attacker');
  },
  { immediate: true },
);

watch([viewport, defenseVisible], () => {
  moveSettled('attacker');
  moveSettled('defender');
});

watch(visible, shown => {
  if (shown) return;
  clearFlightTimer('attacker');
  clearFlightTimer('defender');
  pos.attacker.settled = false;
  pos.defender.settled = false;
  zoomed.value = null;
});

watch(facesShown, shown => {
  if (!shown) zoomed.value = null;
});

const dissolveIntercept = computed(
  () => 1 - dissolveProgress.value * (DISSOLVE_SLOPE + 1),
);

const slotStyle = side => ({
  left: `${pos[side].x}px`,
  top: `${pos[side].y}px`,
  transform: `translate(-50%, -50%) scale(${pos[side].scale})`,
  transition: `left ${duration('effectRevealFlight')}ms cubic-bezier(0.2, 0.8, 0.2, 1), top ${duration('effectRevealFlight')}ms cubic-bezier(0.2, 0.8, 0.2, 1), transform ${duration('effectRevealFlight')}ms cubic-bezier(0.2, 0.8, 0.2, 1)`,
  ...(cardsDissolving.value ? { filter: 'url(#battle-card-dissolve)' } : {}),
  zIndex: side === 'attacker' ? 1 : 2,
});

const flipStyle = computed(() => ({
  transform: facesShown.value ? 'rotateY(0deg)' : 'rotateY(180deg)',
  transformStyle: 'preserve-3d',
  transition: `transform ${duration('effectRevealFlip')}ms ease`,
}));

const backFaceStyle = {
  backfaceVisibility: 'hidden',
  WebkitBackfaceVisibility: 'hidden',
  transform: 'rotateY(180deg)',
  pointerEvents: 'none',
};

const frontFaceStyle = computed(() => ({
  backfaceVisibility: 'hidden',
  WebkitBackfaceVisibility: 'hidden',
  transform: 'rotateY(0deg)',
  // лицом карты можно пользоваться: текст в окне прокручивается колесом
  pointerEvents: facesShown.value && cardsVisible.value ? 'auto' : 'none',
}));

const backFrameStyle = side => {
  if (!framesOn.value) return {};
  const tone = FRAME_TONES[side === 'attacker' ? 'attack' : 'defense'];
  return {
    '--card-line': tone.line,
    'backgroundImage': tone.gradient,
    'backgroundOrigin': 'border-box',
    'boxShadow': frameGlow(tone.glow),
  };
};

const valueOf = side => (side === 'attacker' ? values.value.attack : values.value.defense);
const changedOf = side =>
  side === 'attacker' ? valueChanged.value.attack : valueChanged.value.defense;

// Обводка и свечение роли появляются, когда вылетела карта защиты (или карта открылась без неё)
const framesOn = computed(() => defenseVisible.value || facesShown.value);

const updateViewport = () => {
  if (typeof window === 'undefined') return;
  viewport.value = { width: window.innerWidth, height: window.innerHeight };
};

onMounted(() => {
  setBattleRevealMounted(true);
  updateViewport();
  window.addEventListener('resize', updateViewport);
});

onBeforeUnmount(() => {
  setBattleRevealMounted(false);
  clearFlightTimer('attacker');
  clearFlightTimer('defender');
  window.removeEventListener('resize', updateViewport);
});
</script>
