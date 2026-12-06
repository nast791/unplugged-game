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

    <ActionButton :label="TOOLTIPS.rail.log()" disabled>
      <Icon name="lucide:scroll-text" />
    </ActionButton>

    <ActionButton :label="TOOLTIPS.rail.menu()" @click="openGameMenu()">
      <Icon name="lucide:settings" />
    </ActionButton>
  </section>
</template>

<script setup>
// Панель кнопок действий вверху
import FinishButton from '~/components/molecules/game/controls/FinishButton.vue';
import ActionButton from '~/components/molecules/game/controls/ActionButton.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { openGameMenu } from '~/composables/ui/useGameMenu.js';
import MoveIcon from '~/svg/game/move.svg';

const props = defineProps({
  compact: { type: Boolean, default: false },
});

const emit = defineEmits(['toggle-view']);

const { movement, deckClickable, onDeckClick } = useGameSession();
</script>
