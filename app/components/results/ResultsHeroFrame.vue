<template>
  <div
    class="from-[#fff7e3] via-gold-light to-gold-soft size-210 shrink-0 rounded-12 bg-gradient-to-br p-7 shadow-[0_0_calc(var(--spacing)*26)_rgba(242,210,154,0.24)]"
  >
    <div class="border-app/70 bg-surface-2 size-full overflow-hidden rounded-5 border">
      <APicture v-if="portrait" :src="portrait" provider="none" :alt="name" class="size-full" />

      <span v-else class="flex size-full items-center justify-center">
        <span class="text-30 text-dim leading-none font-semibold tracking-[0.04em]">
          {{ initials }}
        </span>
      </span>
    </div>
  </div>
</template>

<script setup>
// Портрет героя в окне победы/поражения
import APicture from '~/components/atoms/APicture.vue';
import { useHero } from '~/composables/heroes/useHero.js';

const props = defineProps({
  src: { type: String, default: '' },
  name: { type: String, default: '' },
});

const { name, portrait, initials } = useHero(() => ({ name: props.name, portrait: props.src }));
</script>
