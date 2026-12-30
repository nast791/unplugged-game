<template>
  <div v-if="props.randomHeroes" class="flex min-w-0 flex-1 items-center gap-10">
    <AHexagon
      preset="hexagon"
      class="h-90 w-104 shrink-0"
      :ui="{
        hexagon_frame: 'bg-gradient-to-b from-gray via-line to-app',
        hexagon_body: 'inset-2',
      }"
      :style="{
        filter:
          'drop-shadow(0 0 calc(var(--spacing) * 1) color-mix(in srgb, var(--color-white) 18%, transparent)) drop-shadow(0 0 calc(var(--spacing) * 5) color-mix(in srgb, var(--color-dim) 10%, transparent))',
      }"
      aria-hidden="true"
    >
      <span
        class="flex size-full items-center justify-center"
        :style="{ background: HEX_PLATE_GRADIENT }"
      >
        <Icon name="lucide:dices" class="text-dim size-24!" />
      </span>
    </AHexagon>
    <span class="text-16 text-ink">Случайный герой</span>
  </div>

  <div v-else class="min-w-0 flex-1">
    <ASelect
      v-model="props.slot.heroId"
      :ui="{
        select_trigger:
          'flex w-fit max-w-full min-w-0 items-center border-0! bg-transparent px-0 py-0 text-left text-ink hover:text-gold-light',
      }"
      :options="heroOptions(props.index)"
      :aria-label="`Герой места ${props.index + 1}`"
    >
      <template #trigger>
        <span class="flex min-w-0 items-center gap-10">
          <span class="relative block h-90 w-104 shrink-0">
            <AHexagon
              preset="hexagon"
              class="size-full pointer-events-none"
              :ui="{
                hexagon_frame: 'bg-gradient-to-b from-gray via-line to-app',
                hexagon_body: 'inset-2',
              }"
              :style="{
                filter:
                  'drop-shadow(0 0 calc(var(--spacing) * 1) color-mix(in srgb, var(--color-white) 18%, transparent)) drop-shadow(0 0 calc(var(--spacing) * 5) color-mix(in srgb, var(--color-dim) 10%, transparent))',
              }"
              aria-hidden="true"
            >
              <span class="block size-full" :style="{ background: HEX_PLATE_GRADIENT }" />
            </AHexagon>

            <APicture
              v-if="heroArt(props.slot.heroId)"
              :src="heroArt(props.slot.heroId)"
              provider="none"
              :alt="currentHero(props.slot.heroId)?.name ?? ''"
              class="pointer-events-none absolute -inset-4 z-10"
              :ui="{
                picture_root: 'relative block overflow-visible rounded-none! bg-transparent',
                picture_img: 'size-full object-contain scale-110',
              }"
              :style="{
                clipPath:
                  'polygon(0 0, 100% 0, 94.64% 50%, 72.32% 93.88%, 27.68% 93.88%, 5.36% 50%, 0 50%)',
              }"
            />
            <span
              v-else
              class="text-22 text-ink pointer-events-none absolute inset-0 z-10 flex items-center justify-center font-semibold"
            >
              {{ heroInitial(props.slot.heroId) }}
            </span>
          </span>

          <span class="flex min-w-0 flex-col gap-2">
            <span class="text-18 text-ink truncate font-medium">
              {{ currentHero(props.slot.heroId)?.name ?? '' }}
            </span>
            <span
              v-if="healthOf(props.slot.heroId)"
              class="text-14 text-dim flex items-center gap-4"
            >
              <Icon name="mdi:heart" class="text-dim size-16 shrink-0" aria-hidden="true" />
              {{ healthOf(props.slot.heroId) }} HP
            </span>
          </span>
        </span>
      </template>
    </ASelect>
  </div>
</template>

<script setup>
// Герой места в настройке партии
import { HEX_PLATE_GRADIENT } from '#shared/constants/tuning.js';
import AHexagon from '~/components/atoms/AHexagon.vue';
import APicture from '~/components/atoms/APicture.vue';
import ASelect from '~/components/atoms/ASelect.vue';
import { useGameSetupHeroes } from '~/composables/lobby/useGameSetupHeroes.js';

const props = defineProps({
  slot: { type: Object, required: true },
  index: { type: Number, required: true },
  heroes: { type: Array, default: () => [] },
  slots: { type: Array, default: () => [] },
  randomHeroes: { type: Boolean, default: false },
});

const { currentHero, heroArt, heroInitial, healthOf, heroOptions } = useGameSetupHeroes({
  heroes: () => props.heroes,
  slots: () => props.slots,
});
</script>
