<template>
  <ActionButton
    data-ok-control
    :label="TOOLTIPS.rail.ok({ label })"
    :pulse="active"
    :disabled="!active"
    @click="click"
  >
    <Icon name="lucide:check" />
  </ActionButton>
</template>

<script setup>
// Кнопка подтверждения
import ActionButton from '~/components/game/ActionButton.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { battleResultShown, dismissBattleResult } from '~/composables/battle/useBattleGate.js';
import {
  battleFinishReady,
  battleRevealActive,
} from '~/composables/battle/useBattleRevealGate.js';

const { okControl, pending, isGameOver, onFinishAction, choicePicked, choiceComplete } =
  useGameSession();

const hasChoice = computed(() => choicePicked.value.length > 0);
const closing = computed(() => {
  if (battleRevealActive().value) return battleFinishReady().value === true;
  return battleResultShown().value === true;
});
// пока идёт показ битвы, кнопка закрытия появляется только после всех строк и урона
const battleRevealBusy = computed(
  () =>
    battleRevealActive().value &&
    battleResultShown().value &&
    !battleFinishReady().value,
);
const active = computed(() => {
  if (pending.value || battleRevealBusy.value) return false;
  // закрытие боя доступно и в законченной партии: иначе финальный экран не дождётся исчезновения карт
  if (closing.value) return true;
  // показ битвы может ещё завершать выбор/расчёт после вердикта: не гасим кнопку раньше карт
  if (isGameOver.value && !battleRevealActive().value) return false;
  return (
    (hasChoice.value && choiceComplete.value) ||
    (okControl.value.visible === true && okControl.value.enabled === true)
  );
});
const label = computed(() => {
  if (closing.value) return battleRevealActive().value ? 'Завершить битву' : 'Закрыть';
  return hasChoice.value ? 'Подтвердить' : okControl.value.label || 'Завершить действие';
});

const click = () => {
  if (closing.value) return dismissBattleResult();
  return onFinishAction();
};
</script>
