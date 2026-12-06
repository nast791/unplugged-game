<template>
  <div class="pointer-events-none relative h-50 w-35 shrink-0 self-center" data-battle-swords>
    <span
      class="bg-brick/40 blur-16 absolute top-50 left-1/2 size-64 -translate-1/2 rounded-full"
      aria-hidden="true"
    />

    <APicture
      v-for="side in SIDES"
      :key="side"
      :src="SWORD"
      provider="none"
      alt=""
      aria-hidden="true"
      :ui="pictureUi(side)"
    />
  </div>
</template>

<script setup>
// Перекрещенные мечи между картами битвы
import APicture from '~/components/atoms/APicture.vue';

const SWORD = '/images/ui/sword.webp';
// Два зеркальных меча: правый отражён по X и качается в противофазе, поэтому различие — только сторона
const SIDES = ['left', 'right'];

/**
 * Кадр стоит `top-26` (позиция владельца), клинок 60: перекрестие — у гарды, на 72% высоты, то есть
 * `26 + 60 × 0.72 ≈ 69` от верха контейнера. Пятно свечения (`top-50` — позиция владельца) —
 * в акцентном морковном тоне, как и всё «красное» в окне битвы.
 */
const pictureUi = side => ({
  picture_root: `battle-sword-${side} absolute top-26 right-0 left-0 m-auto block h-50 w-auto bg-transparent drop-shadow-[0_0_calc(var(--spacing)*6)_rgba(253,230,138,0.6)]`,
  picture_img: 'h-full w-auto object-contain',
});
</script>
