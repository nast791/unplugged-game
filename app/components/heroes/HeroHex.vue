<template>
  <button
    type="button"
    class="group relative block h-139 w-120.5 shrink-0 focus-visible:z-20"
    :class="props.active && 'z-10'"
    :style="activeGlow"
    :aria-label="locked ? `Герой закрыт: ${name}` : `Герой: ${name}`"
    :aria-pressed="props.active"
    @click="emit('select', props.hero)"
  >
    <AHexagon preset="hexagonPoint" class="size-full" :ui="skin">
      <APicture
        v-if="hexPortrait"
        :src="hexPortrait"
        provider="none"
        :alt="name"
        :ui="{ picture_img: 'object-contain scale-110' }"
        :style="plateStyle"
        :class="['size-full', locked && 'grayscale']"
      />

      <span
        v-else
        class="via-surface-2/60 to-app/90 pointer-events-none flex size-full items-center justify-center bg-gradient-to-b from-white/5"
      >
        <span class="text-dim text-24 leading-none font-semibold tracking-[0.04em]">
          {{ initials }}
        </span>
      </span>

      <span
        class="to-app/55 pointer-events-none absolute inset-0 bg-gradient-to-b from-white/15 via-transparent"
        aria-hidden="true"
      />

      <span
        v-if="props.active"
        class="bg-gold-soft/10 pointer-events-none absolute inset-0"
        aria-hidden="true"
      />
    </AHexagon>
  </button>
</template>

<script setup>
// Гекс героя в сетке героев
import AHexagon from '~/components/atoms/AHexagon.vue';
import APicture from '~/components/atoms/APicture.vue';
import { useHero } from '~/composables/heroes/useHero.js';
import { HEX_PLATE_GRADIENT } from '#shared/constants/tuning.js';

const props = defineProps({
  hero: { type: Object, required: true },
  active: { type: Boolean, default: false },
});

const emit = defineEmits(['select']);

const { name, hexPortrait, initials, locked } = useHero(() => props.hero);

const plateStyle = { background: HEX_PLATE_GRADIENT };

const skin = computed(() => ({
  hexagon_frame: props.active
    ? 'bg-gradient-to-b from-[#ffedc0] via-gold-soft to-[#8f6838]'
    : 'bg-gradient-to-b from-dim via-gray to-app group-hover:from-white/80 group-hover:via-dim group-hover:to-line',
  hexagon_body: 'inset-2 bg-app',
}));

const activeGlow = computed(() =>
  props.active
    ? {
        filter:
          'drop-shadow(0 0 calc(var(--spacing) * 3) color-mix(in srgb, var(--color-gold-soft) 55%, transparent)) drop-shadow(0 0 calc(var(--spacing) * 14) color-mix(in srgb, var(--color-gold-soft) 28%, transparent))',
      }
    : undefined,
);
</script>
