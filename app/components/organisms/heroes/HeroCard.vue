<template>
  <section
    :class="[panel.panel_frame, 'relative z-20 my-24 flex min-h-0 min-w-0 flex-1 shadow-2xl']"
  >
    <div
      :class="[panel.panel_body, 'backdrop-blur-16 flex min-h-0 flex-1 flex-col overflow-hidden']"
    >
      <HeroCardHeader v-model="activeTab" :hero="props.hero" />

      <div class="min-h-0 flex-1 p-24">
        <HeroOverviewTab v-if="activeTab === 'overview'" :hero="props.hero" />
      </div>
    </div>
  </section>
</template>

<script setup>
// Карточка героя
import HeroCardHeader from '~/components/molecules/heroes/HeroCardHeader.vue';
import HeroOverviewTab from '~/components/molecules/heroes/HeroOverviewTab.vue';
import { useUI } from '~/composables/ui/useUI';

const props = defineProps({
  hero: { type: Object, required: true },
});

const activeTab = ref('overview');
const { styles: panel } = useUI('heroPanel');
</script>
