<template>
  <AModal
    name="gameSetup"
    title="Битва"
    preset="modalParty"
    :close-btn="false"
    :close-on-overlay="!busy"
    :close-on-escape="!busy"
  >
    <template #header>
      <ModalHeader
        title="Битва"
        :help="TOOLTIPS.gameSetup.mode()"
        help-label="Подсказка: битва"
        close-label="Закрыть настройку партии"
        :disabled="busy"
        @close="closeSetup"
      />
    </template>

    <fieldset class="contents" :disabled="busy">
      <div class="grid grid-cols-1 gap-24 md:grid-cols-2" :class="busy ? 'opacity-60' : ''">
        <GameSetupParticipants
          :slots="slots"
          :heroes="heroes"
          :controls="CONTROLS"
          :can-add="canAddSlot"
          :can-remove="canRemoveSlot"
          :random-heroes="fieldValue('randomHeroes')"
          :random-places="fieldValue('randomPlaces')"
          :teams="isTeamGame"
          :dragging-index="draggingIndex"
          :over-index="overIndex"
          :handle-props="handleProps"
          :target-props="targetProps"
          @add="addSlot"
          @remove="removeSlot"
          @move="moveBy"
        />

        <div class="border-line/70 min-w-0 md:border-l-2 md:pl-24">
          <SettingsForm
            :fields="settingsFields"
            @update:field="setFieldValue"
            @action="onFieldAction"
          />
        </div>
      </div>
    </fieldset>

    <VisuallyHidden aria-live="polite">{{ announcement }}</VisuallyHidden>

    <template #footer>
      <ModalFooter :error="errorMessage" :status="busy ? statusText : ''">
        <AButton variant="cancel" class="h-52 min-w-180" @click="cancel">Отмена</AButton>
        <AButton
          variant="bronze"
          class="h-52 min-w-180"
          :ui="{
            spinner: 'size-18 shrink-0 animate-spin rounded-full border-2 border-line border-t-gold-soft',
          }"
          :disabled="busy || !canStart"
          :loading="busy"
          @click="start"
        >
          {{ startLabel }}
        </AButton>
      </ModalFooter>
    </template>
  </AModal>
</template>

<script setup>
// Создание партии
import { VisuallyHidden } from 'reka-ui';
import AButton from '~/components/atoms/AButton.vue';
import AModal from '~/components/atoms/AModal.vue';
import GameSetupParticipants from '~/components/lobby/GameSetupParticipants.vue';
import ModalFooter from '~/components/modals/ModalFooter.vue';
import ModalHeader from '~/components/modals/ModalHeader.vue';
import SettingsForm from '~/components/settings/SettingsForm.vue';
import { GAME_SETUP_CONTROLS as CONTROLS } from '~/constants/game-setup.js';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { useGameSetup } from '~/composables/lobby/useGameSetup.js';
import { useGameSetupCreate } from '~/composables/lobby/useGameSetupCreate.js';

const props = defineProps({
  content: { type: Object, default: () => null },

  navigate: { type: Function, default: null },
});

const setup = useGameSetup(() => props.content?.heroes ?? []);
const {
  heroes,
  settingsFields,
  slots,
  announcement,
  fieldValue,
  setFieldValue,
  onFieldAction,
  isTeamGame,
  canAddSlot,
  canRemoveSlot,
  draggingIndex,
  overIndex,
  handleProps,
  targetProps,
  addSlot,
  removeSlot,
  moveBy,
  canStart,
} = setup;

const { busy, errorMessage, statusText, startLabel, start, cancel, closeSetup } =
  useGameSetupCreate({ setup, navigate: () => props.navigate });
</script>
