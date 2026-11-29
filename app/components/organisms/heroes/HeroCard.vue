<template>
  <section
    class="from-info/25 to-pink/25 rounded-6 relative z-20 my-24 flex min-h-0 min-w-0 flex-1 bg-gradient-to-br via-white/10 p-2 shadow-2xl"
  >
    <div class="bg-app/55 rounded-5 backdrop-blur-16 flex min-h-0 flex-1 flex-col overflow-hidden">
      <HeroCardHeader :hero="props.hero" />

      <div class="min-h-0 flex-1 p-24" />
    </div>
  </section>
</template>

<script setup>
// Карточка героя
import HeroCardHeader from '~/components/molecules/heroes/HeroCardHeader.vue';

const props = defineProps({
  hero: { type: Object, required: true },
});
</script>
