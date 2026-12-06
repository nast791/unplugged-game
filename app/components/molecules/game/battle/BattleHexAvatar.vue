<template>
  <AHexagon class="h-56 w-65 shrink-0" :ui="HEX_UI" :frame-style="frameStyle">
    <APicture
      v-if="props.src"
      :src="props.src"
      provider="none"
      :alt="props.name"
      class="size-full"
      :class="props.dead && 'grayscale'"
      :ui="PICTURE_UI"
      :style="plateStyle"
    />

    <span v-else class="block size-full" :class="props.dead && 'opacity-60'" :style="plateStyle" />
  </AHexagon>
</template>

<script setup>
// Гекс бойца в окне битвы
import AHexagon from '~/components/atoms/AHexagon.vue';
import APicture from '~/components/atoms/APicture.vue';
import { FRAME_TONES } from '~/constants/frames.js';
import { HEX_PLATE_GRADIENT } from '#shared/constants/tuning.js';

/**
 * Форма и пропорции — как у гексов героев (плоская грань сверху, `173×150` на рельсе, здесь `65×56`):
 * на квадрате гекс выходил сплющенным. Рамка тоньше пресета (`app/ui/hexagon.js` держит 3 единицы) —
 * 2 единицы. Цвет рамки — тон роли из `FRAME_TONES`: у атакующего как у атакующей карты, у защитника
 * как у защиты.
 */
const HEX_UI = { hexagon_body: 'inset-2' };

/**
 * Портрет — круглая фишка бойца (`side.image`): её низ срезан под круг, и в гексе это скругление
 * просвечивало. Кадр **не увеличиваем** (`object-contain`: фишка входит целиком, полосы по бокам
 * закрывает подложка `HEX_PLATE_GRADIENT`), а чуть сдвигаем вниз на 3 единицы — круглая кромка уходит
 * под нижнюю грань гекса и обрезается.
 */
const PICTURE_UI = { picture_img: 'object-contain translate-y-4' };
const plateStyle = { background: HEX_PLATE_GRADIENT };

const props = defineProps({
  src: { type: String, default: '' },
  name: { type: String, default: '' },
  dead: { type: Boolean, default: false },
  tone: { type: String, default: 'active' },
});

const frameStyle = computed(() => ({
  background: (FRAME_TONES[props.tone] ?? FRAME_TONES.active).gradient,
}));
</script>
