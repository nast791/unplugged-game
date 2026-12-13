<template>
  <section
    :class="[
      panel.panel_frame,
      'hero-card-w relative z-20 my-24 flex min-h-0 min-w-0 flex-col shadow-2xl',
    ]"
  >
    <div
      :class="[panel.panel_body, 'backdrop-blur-16 flex min-h-0 flex-1 flex-col overflow-hidden']"
    >
      <HeroCardContent :hero="props.hero" />
    </div>
  </section>
</template>

<script setup>
// Карточка героя на странице героев
import HeroCardContent from '~/components/molecules/heroes/HeroCardContent.vue';
import { useUI } from '~/composables/ui/useUI';

const props = defineProps({
  /** Модель карточки (`heroCardModel`), а не сырая сводка пака. */
  hero: { type: Object, required: true },
});

const { styles: panel } = useUI('heroPanel');
</script>
