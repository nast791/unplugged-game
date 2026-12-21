<template>
  <AModal
    name="confirm"
    :title="request?.title ?? ''"
    preset="modalParty"
    :close-btn="false"
    :ui="{ modal_content: 'w-560' }"
  >
    <template #header>
      <ModalHeader
        :title="request?.title ?? ''"
        close-label="Закрыть подтверждение"
        @close="cancel"
      />
    </template>

    <p class="text-16 text-ink">{{ request?.text }}</p>

    <template #footer>
      <ModalFooter>
        <AButton variant="cancel" class="h-52 min-w-180" @click="cancel">
          {{ request?.cancelLabel ?? 'Отмена' }}
        </AButton>

        <AButton variant="bronze" class="h-52 min-w-180" @click="confirm">
          {{ request?.confirmLabel ?? 'Подтвердить' }}
        </AButton>
      </ModalFooter>
    </template>
  </AModal>
</template>

<script setup>
// Универсальное подтверждение
import AButton from '~/components/atoms/AButton.vue';
import AModal from '~/components/atoms/AModal.vue';
import ModalFooter from '~/components/molecules/modals/ModalFooter.vue';
import ModalHeader from '~/components/molecules/modals/ModalHeader.vue';
import { useConfirm } from '~/composables/ui/useConfirm.js';

const { request, isOpen, answerConfirm } = useConfirm();

watch(isOpen, open => {
  if (!open) answerConfirm(false);
});

const confirm = () => answerConfirm(true);

const cancel = () => answerConfirm(false);
</script>
