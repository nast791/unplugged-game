<template>
  <div
    class="rounded-8 relative h-295 w-200 shrink-0 bg-white p-4"
    :class="!props.disabled && 'shadow-[0_0_calc(var(--spacing)*10)_0_rgba(255,255,255,0.42)]'"
    :data-card-mode="props.mode"
  >
    <div class="rounded-6 bg-app flex h-full w-full flex-col overflow-hidden">
      <CardArt
        :card="card"
        :value="props.value"
        :value-changed="props.valueChanged"
        :disabled="props.disabled"
        :boost="props.boost"
        :collapsed="hiddenArt"
      />

      <CardBody
        :card="card"
        :mode="props.mode"
        :highlight="props.highlight"
        :collapsed="hiddenArt"
      />
    </div>

    <Transition enter-active-class="transition-opacity" enter-from-class="opacity-0">
      <CardData
        v-if="hiddenArt"
        :card="card"
        :value="props.value"
        :value-changed="props.valueChanged"
        :disabled="props.disabled"
        :boost="props.boost"
      />
    </Transition>

    <ATooltip v-if="props.mode !== 'hand'" :text="eyeTooltip">
      <button
        type="button"
        data-card-eye
        class="bg-app/70 hover:bg-app absolute top-8 right-8 z-30 flex size-26 cursor-pointer items-center justify-center rounded-full text-white"
        :aria-pressed="hiddenArt"
        @click.stop="toggleArt"
      >
        <Icon
          :name="hiddenArt ? 'lucide:eye-off' : 'lucide:eye'"
          class="size-16!"
          aria-hidden="true"
        />
      </button>
    </ATooltip>

    <div
      v-if="props.disabled && props.mode !== 'detail'"
      class="rounded-8 bg-app/30 pointer-events-none absolute inset-0 z-20"
      aria-hidden="true"
    />
  </div>
</template>

<script setup>
// Карта
import ATooltip from '~/components/atoms/ATooltip.vue';
import CardArt from '~/components/molecules/game/cards/CardArt.vue';
import CardBody from '~/components/molecules/game/cards/CardBody.vue';
import CardData from '~/components/molecules/game/cards/CardData.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';

const props = defineProps({
  card: { type: Object, required: true },
  disabled: { type: Boolean, default: false },
  boost: { type: Boolean, default: false },

  highlight: { type: Array, default: () => [] },

  value: { type: Number, default: null },
  valueChanged: { type: Boolean, default: false },

  mode: { type: String, default: 'hand' },
});

const hiddenArt = ref(false);
const eyeTooltip = computed(() => (hiddenArt.value ? TOOLTIPS.card.eyeOff() : TOOLTIPS.card.eye()));

const toggleArt = () => {
  hiddenArt.value = !hiddenArt.value;
};
</script>
