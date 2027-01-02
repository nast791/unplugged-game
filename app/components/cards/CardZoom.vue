<template>
  <Teleport to="body">
    <div
      ref="root"
      data-esc-layer
      data-keep-selection
      class="bg-app/85 backdrop-blur-8 fixed inset-0 z-[100] flex cursor-zoom-out flex-col items-center justify-center gap-16 p-24"
      tabindex="-1"
      @click="emit('close')"
      @contextmenu.prevent="emit('close')"
      @keydown.escape="emit('close')"
      @keydown.left.prevent="emit('step', -1)"
      @keydown.right.prevent="emit('step', 1)"
    >
      <div data-zoom-card class="h-660 w-440 cursor-auto" @click.stop @contextmenu.prevent.stop>
        <Card
          :card="props.card"
          mode="detail"
          :tone="props.tone"
          :value="props.value"
          :value-changed="props.valueChanged"
          :disabled="!props.playable"
          class="origin-top-left scale-220"
        />
      </div>

      <div
        v-if="props.controls"
        data-detail-controls
        class="flex cursor-auto flex-col items-center gap-8"
        @click.stop
        @contextmenu.prevent.stop
      >
        <div class="flex items-center gap-16">
          <span class="text-16 text-white/70" data-detail-count>
            Карт в руке: {{ props.count }}
          </span>

          <ATooltip :text="TOOLTIPS.card.play()">
            <AButton
              variant="secondary"
              data-detail-play
              :disabled="!props.playable"
              @click="emit('play')"
            >
              Разыграть
            </AButton>
          </ATooltip>
        </div>

        <div class="flex items-center gap-12">
          <ATooltip :text="TOOLTIPS.card.prev()">
            <AButton
              variant="secondary"
              icon
              data-detail-prev
              :disabled="props.single"
              @click="emit('step', -1)"
            >
              <Icon name="lucide:chevron-left" class="size-22!" aria-hidden="true" />
            </AButton>
          </ATooltip>

          <ATooltip :text="TOOLTIPS.card.next()">
            <AButton
              variant="secondary"
              icon
              data-detail-next
              :disabled="props.single"
              @click="emit('step', 1)"
            >
              <Icon name="lucide:chevron-right" class="size-22!" aria-hidden="true" />
            </AButton>
          </ATooltip>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
// Увеличенный просмотр карты из руки или боя
import { provide } from 'vue';
import AButton from '~/components/atoms/AButton.vue';
import ATooltip from '~/components/atoms/ATooltip.vue';
import Card from '~/components/cards/Card.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { MODAL_LAYER } from '~/composables/ui/useModal';

provide(MODAL_LAYER, true);

const props = defineProps({
  card: { type: Object, required: true },
  count: { type: Number, default: 0 },
  playable: { type: Boolean, default: false },
  single: { type: Boolean, default: false },
  controls: { type: Boolean, default: true },
  tone: { type: String, default: 'active' },
  value: { type: Number, default: null },
  valueChanged: { type: Boolean, default: false },
});

const emit = defineEmits(['close', 'step', 'play']);

const root = ref(null);

watch(
  () => props.card,
  async () => {
    await nextTick();
    root.value?.focus?.();
  },
  { immediate: true },
);
</script>
