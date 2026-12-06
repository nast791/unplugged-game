<template>
  <section
    v-if="visible"
    ref="root"
    :class="rootClass"
    :style="rootStyle"
    data-battle-window
    aria-label="Битва"
  >
    <div v-if="collapsed" class="flex flex-col items-center gap-8">
      <div
        class="battle-frame rounded-10 backdrop-blur-16 flex flex-col border-2 border-transparent shadow-2xl"
      >
        <BattleHeader
          compact
          :stage="stageLabel"
          :numbers="numbers"
          :dragging="isDragging"
          @expand="expandAfterDrag"
          @pointerdown="beginMiniDrag"
        />
      </div>
    </div>

    <div v-else data-battle-body :class="windowClass" @click="onBodyClick">
      <BattleHeader
        :stage="stageLabel"
        :replay-active="replayActive"
        :dragging="isDragging"
        @skip="skip"
        @collapse="collapse"
        @pointerdown="beginDrag"
      />

      <div class="flex shrink-0 items-start justify-center gap-12 p-12">
        <BattleSide
          v-if="attacker"
          :side="attacker"
          :highlight="activeMoments"
          :boost="boostSide === 'attacker' ? boostCard : null"
          :taken="takenOf(attacker)"
          :back="backOf(attacker)"
        />

        <BattleSwords v-if="showSwords" />

        <BattleSide
          v-if="defender"
          :side="defender"
          :highlight="activeMoments"
          :boost="boostSide === 'defender' ? boostCard : null"
          :taken="takenOf(defender)"
          :back="backOf(defender)"
        />
      </div>

      <BattleSteps :steps="steps" :shown-steps="shownSteps" :revealed="revealed" />

      <BattleFooter
        :finished="finished"
        :result="result"
        :action-visible="actionVisible"
        :action-label="actionLabel"
        :action-disabled="actionDisabled"
        @action="onAction"
      />

      <ATooltip :text="TOOLTIPS.battle.resize()" side="left">
        <div
          data-battle-resize
          class="absolute right-0 bottom-0 size-16 cursor-nwse-resize touch-none"
          role="separator"
          tabindex="0"
          :aria-label="TOOLTIPS.battle.resize()"
          @pointerdown="beginResize"
          @keydown="onResizeKey"
        />
      </ATooltip>
    </div>
  </section>
</template>

<script setup>
// Окно битвы
import ATooltip from '~/components/atoms/ATooltip.vue';
import BattleFooter from '~/components/molecules/game/battle/BattleFooter.vue';
import BattleHeader from '~/components/molecules/game/battle/BattleHeader.vue';
import BattleSide from '~/components/molecules/game/battle/BattleSide.vue';
import BattleSteps from '~/components/molecules/game/battle/BattleSteps.vue';
import BattleSwords from '~/components/molecules/game/battle/BattleSwords.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { useHeroPacks } from '~/composables/api/heroes.js';
import { BATTLE_MIN_SIZE, useBattleView } from '~/composables/game/useBattleView.js';
import { registerBattleDismiss, setBattleResultShown } from '~/composables/game/useBattleGate.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { useDraggable } from '~/composables/ui/useDraggable.js';
import { cn } from '~/ui/cn.js';

const props = defineProps({
  focus: { type: Boolean, default: false },
});

const {
  visible,
  sides,
  steps,
  shownSteps,
  activeMoments,
  stageLabel,
  numbers,
  result,
  taken,
  revealed,
  showSwords,
  boost,
  finished,
  replayActive,
  canClose,
  skip,
  dismiss,
} = useBattleView();
const { okControl, onFinishAction, pending } = useGameSession();

const { heroPack } = useHeroPacks();

const backOf = side => heroPack(side?.heroId)?.cardBack ?? '';

const SCREEN_MARGIN = 24;
const KEY_STEP = 24;

const root = ref(null);

const minimized = ref(false);
const place = ref(null);
const size = ref(null);
const grabbed = ref({ width: 0, height: 0 });

const attacker = computed(() => sides.value.find(side => side.side === 'attacker') ?? null);
const defender = computed(() => sides.value.find(side => side.side === 'defender') ?? null);

const okVisible = computed(() => okControl.value.visible === true);

const boostCard = computed(() => boost.value?.card ?? null);
const boostSide = computed(() => boost.value?.side ?? null);

/**
 * Кнопка действия одна на все случаи: итог боя закрывает «Закрыть», а идущее действие, эффект или
 * битва — та же кнопка с подписью из движка (`okControl.label`). Различается только обработчик.
 */
const actionVisible = computed(
  () => (finished.value && canClose.value) || (!finished.value && okVisible.value),
);
const actionLabel = computed(() =>
  finished.value ? 'Закрыть' : okControl.value.label || 'Завершить',
);
const actionDisabled = computed(() =>
  finished.value ? pending.value : !okControl.value.enabled || pending.value,
);
const onAction = () => (finished.value ? dismiss() : onFinishAction());

const collapsed = computed(() => minimized.value);

const expand = () => {
  minimized.value = false;
};

const collapse = () => {
  minimized.value = true;
};

const takenOf = side => Number(taken.value?.[side?.side]) || 0;

const onBodyClick = event => {
  if (!replayActive.value) return;
  if (event?.target?.closest?.('button')) return;
  skip();
};

const onKeydown = event => {
  if (!replayActive.value) return;
  if (![' ', 'Enter', 'Spacebar'].includes(event.key)) return;
  event.preventDefault();
  skip();
};

const onPointerDown = event => {
  if (!finished.value || !visible.value) return;
  if (root.value?.contains?.(event.target)) return;
  if (!event?.target?.closest?.('[data-ok-control]')) return;
  dismiss();
};

onMounted(() => {
  document.addEventListener('keydown', onKeydown);
  document.addEventListener('pointerdown', onPointerDown, true);
  registerBattleDismiss(dismiss);
});

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown);
  document.removeEventListener('pointerdown', onPointerDown, true);
  registerBattleDismiss(null);
  // окна больше нет — снимаем с партии ожидание итога, иначе оно останется висеть навсегда
  setBattleResultShown(false);
});

const measure = () => {
  const rect = root.value?.getBoundingClientRect?.();
  return {
    left: rect?.left ?? 0,
    top: rect?.top ?? 0,
    width: rect?.width ?? BATTLE_MIN_SIZE.width,
    height: rect?.height ?? BATTLE_MIN_SIZE.height,
  };
};

const pin = () => {
  const box = measure();
  grabbed.value = { width: box.width, height: box.height };
  place.value = { x: box.left, y: box.top };
  return box;
};

const clampToScreen = next => ({
  x: Math.min(Math.max(next.x, 0), Math.max(0, window.innerWidth - grabbed.value.width)),
  y: Math.min(Math.max(next.y, 0), Math.max(0, window.innerHeight - grabbed.value.height)),
});

const wasDragged = ref(false);

const { isDragging, handlers } = useDraggable(place, {
  clamp: clampToScreen,
  threshold: 4,
  onStart: () => {
    wasDragged.value = true;
  },
});

const beginDrag = event => {
  if (event.target?.closest?.('button')) return;
  pin();
  handlers.onPointerdown(event);
};

const beginMiniDrag = event => {
  wasDragged.value = false;
  pin();
  handlers.onPointerdown(event);
};

const expandAfterDrag = () => {
  if (wasDragged.value) {
    wasDragged.value = false;
    return;
  }
  expand();
};

const sizeLimit = () => ({
  width: Math.max(BATTLE_MIN_SIZE.width, window.innerWidth - SCREEN_MARGIN * 2),
  height: Math.max(BATTLE_MIN_SIZE.height, window.innerHeight - SCREEN_MARGIN * 2),
});

const clampSize = next => {
  const limit = sizeLimit();
  return {
    width: Math.min(Math.max(next.width, BATTLE_MIN_SIZE.width), limit.width),
    height: Math.min(Math.max(next.height, BATTLE_MIN_SIZE.height), limit.height),
  };
};

let resizing = null;

const onResizeMove = event => {
  if (!resizing || event.pointerId !== resizing.pointerId) return;
  size.value = clampSize({
    width: resizing.width + (event.clientX - resizing.x),
    height: resizing.height + (event.clientY - resizing.y),
  });
};

const stopResize = event => {
  if (resizing && event && event.pointerId !== resizing.pointerId) return;
  resizing = null;
  document.removeEventListener('pointermove', onResizeMove);
  document.removeEventListener('pointerup', stopResize);
  document.removeEventListener('pointercancel', stopResize);
};

const beginResize = event => {
  if (event.button !== 0) return;
  event.preventDefault();

  const box = pin();
  size.value = clampSize({ width: box.width, height: box.height });
  resizing = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    width: box.width,
    height: box.height,
  };

  document.addEventListener('pointermove', onResizeMove);
  document.addEventListener('pointerup', stopResize);
  document.addEventListener('pointercancel', stopResize);
};

const onResizeKey = event => {
  const step = event.shiftKey ? KEY_STEP * 2 : KEY_STEP;
  const delta = {
    ArrowRight: { width: step },
    ArrowLeft: { width: -step },
    ArrowDown: { height: step },
    ArrowUp: { height: -step },
  }[event.key];
  if (!delta) return;

  event.preventDefault();
  const box = pin();
  const current = size.value ?? { width: box.width, height: box.height };
  size.value = clampSize({
    width: current.width + (delta.width ?? 0),
    height: current.height + (delta.height ?? 0),
  });
};

onBeforeUnmount(stopResize);

watch(
  () => props.focus,
  on => {
    if (on) collapse();
  },
  { immediate: true },
);

watch(visible, open => {
  if (!open) return;
  if (props.focus) collapse();
  else expand();
});

watch(finished, done => {
  if (done && !props.focus) expand();
});

const sized = computed(() => Boolean(size.value) && !collapsed.value);

const rootClass = computed(() =>
  cn(
    'pointer-events-auto text-ink min-h-0 select-none',
    place.value && 'fixed z-30',

    !collapsed.value && !size.value && 'w-640 max-w-full',
    place.value && isDragging.value && 'cursor-grabbing',
  ),
);

const windowClass = computed(() =>
  cn(
    'battle-frame rounded-10 backdrop-blur-12 relative flex max-h-[80dvh] min-h-0 w-full flex-col border-2 border-transparent shadow-2xl',
    sized.value && 'h-full max-h-none',
  ),
);

/**
 * Рамка окна — тонкий градиент в тонах рефа: слева-сверху тёплый красноватый, в середине стальной,
 * справа приглушённый циан. Фон — «мыльный»: полупрозрачный градиент под `backdrop-blur`, доска
 * сквозь окно видна размытой. Живёт классом `.battle-frame` (`app/assets/styles.css`) — тот же
 * служит полосе свёрнутого окна; в инлайне остаётся только позиция/размер (`rootStyle`).
 */
const rootStyle = computed(() => {
  if (!place.value) return null;
  const style = { left: `${place.value.x}px`, top: `${place.value.y}px` };
  if (sized.value) {
    style.width = `${size.value.width}px`;
    style.height = `${size.value.height}px`;
  }
  return style;
});
</script>
