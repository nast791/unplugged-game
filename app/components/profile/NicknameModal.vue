<template>
  <AModal
    name="nickname"
    title="Придумайте никнейм"
    preset="modalParty"
    :close-btn="false"
    :close-on-overlay="false"
    :close-on-escape="false"
    :ui="{ modal_content: 'w-500' }"
  >
    <template #header>
      <ModalHeader title="Придумайте никнейм" :closable="false" />
    </template>

    <AInput
      ref="nicknameInput"
      v-model="nickname"
      placeholder="Введите никнейм"
      aria-label="Никнейм"
      autocomplete="nickname"
      :maxlength="24"
      @keydown.enter.prevent="save"
    />

    <template #footer>
      <ModalFooter :error="saveError">
        <AButton
          variant="cancel"
          class="h-52 min-w-180"
          :disabled="saving"
          @click="cancel"
        >
          Отмена
        </AButton>
        <AButton
          variant="bronze"
          class="h-52 min-w-180"
          :disabled="saving || !canSave"
          :loading="saving"
          @click="save"
        >
          Сохранить
        </AButton>
      </ModalFooter>
    </template>
  </AModal>
</template>

<script setup>
// Первый вход: без никнейма игрок не попадает в игру
import AButton from '~/components/atoms/AButton.vue';
import AInput from '~/components/atoms/AInput.vue';
import AModal from '~/components/atoms/AModal.vue';
import ModalFooter from '~/components/modals/ModalFooter.vue';
import ModalHeader from '~/components/modals/ModalHeader.vue';
import { useExitScreen } from '~/composables/lobby/useExitScreen.js';
import { useProfile } from '~/composables/profile/useProfile.js';
import { closeModal, useIsModalOpen } from '~/composables/ui/useModal.js';

const { profile, saveProfile } = useProfile();
const { exitGame } = useExitScreen();
const isOpen = useIsModalOpen('nickname');

const nickname = ref('');
const nicknameInput = ref(null);
const saving = ref(false);
const saveError = ref('');

const canSave = computed(() => nickname.value.trim().length > 0);

watch(
  isOpen,
  open => {
    if (!open) return;
    nickname.value = profile.value?.nick ?? '';
    saveError.value = '';
    saving.value = false;
    nextTick(() => nicknameInput.value?.focus());
  },
  { immediate: true },
);

const save = async () => {
  if (saving.value || !canSave.value) return;
  saving.value = true;
  saveError.value = '';
  try {
    await saveProfile({ name: nickname.value.trim() });
    closeModal('nickname');
  } catch (error) {
    saveError.value =
      error?.data?.message || error?.message || 'Не удалось сохранить никнейм';
  } finally {
    saving.value = false;
  }
};

const cancel = () => {
  closeModal('nickname');
  exitGame();
};
</script>
