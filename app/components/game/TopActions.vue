<template>
  <section class="absolute top-0 right-12 z-30 flex -translate-y-15 flex-row items-start gap-6">
    <FinishButton />

    <ActionButton
      :label="TOOLTIPS.rail.move()"
      :disabled="!deckClickable"
      :out="Boolean(movement)"
      @click="onDeckClick()"
    >
      <MoveIcon />
    </ActionButton>

    <ActionButton
      :label="props.compact ? TOOLTIPS.rail.viewOn() : TOOLTIPS.rail.viewOff()"
      :out="props.compact"
      @click="emit('toggle-view')"
    >
      <Icon :name="props.compact ? 'lucide:minimize-2' : 'lucide:maximize-2'" />
    </ActionButton>

    <ActionButton :label="TOOLTIPS.rail.log()" :out="gameLogOpen" @click="toggleGameLog()">
      <Icon name="lucide:scroll-text" />
    </ActionButton>

    <ActionButton :label="TOOLTIPS.rail.menu()" @click="openGameMenu()">
      <Icon name="lucide:settings" />
    </ActionButton>
  </section>
</template>

<script setup>
// Панель кнопок действий
import FinishButton from '~/components/game/FinishButton.vue';
import ActionButton from '~/components/game/ActionButton.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { openGameMenu } from '~/composables/game/useGameMenu.js';
import { useGameLog } from '~/composables/game/useGameLog.js';
import MoveIcon from '~/svg/game/move.svg';

const props = defineProps({
  compact: { type: Boolean, default: false },
});

const emit = defineEmits(['toggle-view']);

const { movement, deckClickable, onDeckClick } = useGameSession();
const { open: gameLogOpen, toggleGameLog } = useGameLog();
</script>
