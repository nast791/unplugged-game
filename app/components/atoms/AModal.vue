<template>
  <DialogRoot :open="open" :modal="props.modal" @update:open="onOpenChange">
    <DialogPortal>
      <DialogOverlay data-keep-selection :class="styles.modal_overlay" />

      <DialogContent
        data-keep-selection
        :class="styles.modal_content"
        @pointer-down-outside="onPointerDownOutside"
        @interact-outside="onInteractOutside"
        @escape-key-down="onEscapeKeyDown"
      >
        <VisuallyHidden>
          <DialogTitle>{{ props.title || 'Окно' }}</DialogTitle>
          <DialogDescription>{{ props.description || props.title || 'Окно' }}</DialogDescription>
        </VisuallyHidden>

        <header v-if="hasHeader" :class="styles.modal_header">
          <slot name="header">
            <h2 :class="styles.modal_title">{{ props.title }}</h2>
          </slot>

          <DialogClose v-if="props.closeBtn" as-child>
            <slot name="close">
              <AClose />
            </slot>
          </DialogClose>
        </header>

        <AScroll v-if="$slots.default && props.scroll" :ui="styles">
          <div :class="styles.modal_body">
            <slot />
          </div>
        </AScroll>

        <div v-else-if="$slots.default" :class="styles.modal_body">
          <slot />
        </div>

        <footer v-if="$slots.footer || props.error" :class="styles.modal_footer">
          <p v-if="props.error" :class="styles.modal_error" role="alert">{{ props.error }}</p>

          <slot name="footer" />
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup>
import { provide } from 'vue';
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  VisuallyHidden,
} from 'reka-ui';
import AClose from '~/components/atoms/AClose.vue';
import AScroll from '~/components/atoms/AScroll.vue';
import { useUI } from '~/composables/ui/useUI';
import {
  MODAL_LAYER,
  addActiveModal,
  getActiveModals,
  removeActiveModal,
  useModalPayload,
} from '~/composables/ui/useModal';

provide(MODAL_LAYER, true);

const props = defineProps({
  name: { type: String, default: '' },
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  error: { type: String, default: '' },
  modal: { type: Boolean, default: true },
  closeBtn: { type: Boolean, default: true },
  closeOnOverlay: { type: Boolean, default: true },
  closeOnEscape: { type: Boolean, default: true },
  // тело-скролл по умолчанию; false — тело без общего AScroll, окно само решает, что скроллить
  scroll: { type: Boolean, default: true },
  preset: { type: String, default: 'modal' },
  ui: { type: Object, default: () => ({}) },
});

const open = defineModel({ type: Boolean, default: false });
const emit = defineEmits(['openChange']);

const slots = useSlots();
const hasHeader = computed(() => Boolean(slots.header || props.title || props.closeBtn));

const { styles } = useUI(
  () => props.preset,
  () => props.ui,
);

const instanceId = useId();
const registryKey = computed(() => props.name || instanceId);
const payload = useModalPayload(() => registryKey.value);

const active = getActiveModals();
const syncing = ref(false);

if (active.value.includes(registryKey.value)) open.value = true;

watch(
  () => active.value.includes(registryKey.value),
  shouldOpen => {
    if (syncing.value || open.value === shouldOpen) return;
    syncing.value = true;
    open.value = shouldOpen;
    syncing.value = false;
    emit('openChange', shouldOpen);
  },
);

const onOpenChange = value => {
  if (syncing.value || open.value === value) return;
  open.value = value;
  emit('openChange', value);
};

if (import.meta.client) {
  watch(
    open,
    value => {
      if (syncing.value) return;
      if (value) addActiveModal(registryKey.value);
      else removeActiveModal(registryKey.value);
    },
    { immediate: true },
  );

  onBeforeUnmount(() => removeActiveModal(registryKey.value));
}

const onPointerDownOutside = event => {
  if (!props.closeOnOverlay) event.preventDefault();
};

const onInteractOutside = event => {
  if (!props.closeOnOverlay) event.preventDefault();
};

const onEscapeKeyDown = event => {
  if (!props.closeOnEscape) event.preventDefault();
};

defineExpose({ payload });
</script>
