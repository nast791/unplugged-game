<template>
  <AModal
    :name="props.name"
    :title="props.title"
    preset="modalParty"
    :ui="{ modal_content: 'w-1100' }"
    :close-btn="false"
  >
    <template #header>
      <ModalHeader
        :title="props.title"
        :close-label="props.closeLabel"
        @close="closeModal(props.name)"
      />
    </template>

    <slot />

    <template v-if="$slots.footer || props.status" #footer>
      <ModalFooter :status="props.status">
        <slot name="footer" />
      </ModalFooter>
    </template>
  </AModal>
</template>

<script setup>
// Окно стопки карт
import AModal from '~/components/atoms/AModal.vue';
import ModalFooter from '~/components/molecules/modals/ModalFooter.vue';
import ModalHeader from '~/components/molecules/modals/ModalHeader.vue';
import { closeModal } from '~/composables/ui/useModal.js';

const props = defineProps({
  name: { type: String, required: true },
  title: { type: String, default: '' },
  closeLabel: { type: String, default: 'Закрыть' },
  status: { type: String, default: '' },
});
</script>
