<template>
  <div class="border-line bg-surface-2 size-150 shrink-0 overflow-hidden rounded-lg border">
    <APicture v-if="portrait" :src="portrait" provider="none" :alt="name" class="size-full" />

    <span v-else class="flex size-full items-center justify-center">
      <span class="text-32 text-dim leading-none font-semibold tracking-[0.04em]">
        {{ initials }}
      </span>
    </span>
  </div>
</template>

<script setup>
// Портрет героя в окне победы/поражения
import APicture from '~/components/atoms/APicture.vue';
import { useHero } from '~/composables/ui/useHero.js';

const props = defineProps({
  src: { type: String, default: '' },
  name: { type: String, default: '' },
});

const { name, portrait, initials } = useHero(() => ({ name: props.name, portrait: props.src }));
</script>
