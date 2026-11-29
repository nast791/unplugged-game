<template>
  <header class="shrink-0">
    <div class="flex items-center gap-12 px-24 pt-24 pb-20">
      <h1
        class="text-26 leading-none font-normal tracking-[0.12em] break-words text-white uppercase"
      >
        {{ name }}
      </h1>

      <span v-if="locked" class="text-dim inline-flex shrink-0" aria-label="Герой закрыт">
        <Icon name="lucide:lock" class="size-24" aria-hidden="true" />
      </span>
    </div>

    <span
      class="from-info/25 to-pink/25 block h-2 w-full shrink-0 bg-gradient-to-br via-white/10"
      aria-hidden="true"
    />
  </header>
</template>

<script setup>
// Шапка карточки героя
import { useHero } from '~/composables/ui/useHero.js';

const props = defineProps({
  hero: { type: Object, required: true },
});

const { name, locked } = useHero(() => props.hero);
</script>
