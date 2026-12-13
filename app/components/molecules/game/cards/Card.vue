<template>
  <div
    class="after:rounded-9 rounded-12 relative h-295 w-200 shrink-0 border border-transparent after:pointer-events-none after:absolute after:inset-3 after:border after:border-[var(--card-line)] after:content-['']"
    :style="frameStyle"
    :data-card-mode="props.mode"
  >
    <div class="rounded-11 flex h-full w-full flex-col overflow-hidden bg-[#14171d]">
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
        :owner-label="props.ownerLabel"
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
      class="rounded-11 bg-app/30 pointer-events-none absolute inset-0 z-20"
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
import { FRAME_TONES, frameGlow } from '~/constants/frames.js';
import { TOOLTIPS } from '~/constants/tooltips.js';

const props = defineProps({
  card: { type: Object, required: true },
  disabled: { type: Boolean, default: false },
  boost: { type: Boolean, default: false },

  highlight: { type: Array, default: () => [] },

  value: { type: Number, default: null },
  valueChanged: { type: Boolean, default: false },

  mode: { type: String, default: 'hand' },

  // подпись владельца для карт вне партии: на странице героя сессии нет, имя бойца передаёт колода
  ownerLabel: { type: String, default: '' },

  // тон рамки: `active` — золото, `defense` — карта на защите в окне битвы (цвет роли)
  tone: { type: String, default: 'active' },
});

const hiddenArt = ref(false);
const eyeTooltip = computed(() => (hiddenArt.value ? TOOLTIPS.card.eyeOff() : TOOLTIPS.card.eye()));

// Тон рамки — общая таблица `FRAME_TONES` (`app/constants/frames.js`): играбельная — золото (как у гекса
// героя, чей ход), карта защиты в окне битвы — цвет её роли, задизейбленная — серо-сталь. Конструкция
// у всех одна: кольцо 1 px градиентом под прозрачной рамкой, контур `--card-line` в том же тоне
// (его же берут разделитель и скролл) и три слоя ореола
const frameStyle = computed(() => {
  const tone = props.disabled
    ? FRAME_TONES.disabled
    : (FRAME_TONES[props.tone] ?? FRAME_TONES.active);
  return {
    '--card-line': tone.line,
    'backgroundImage': tone.gradient,
    'backgroundOrigin': 'border-box',
    'boxShadow': frameGlow(tone.glow),
  };
});

const toggleArt = () => {
  hiddenArt.value = !hiddenArt.value;
};
</script>
