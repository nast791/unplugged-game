<template>
  <div
    class="border-dim/40 rounded-8 relative flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-28 self-stretch overflow-hidden border-2 border-dashed px-24 py-40 text-center"
    data-deck-empty
  >
    <div class="relative h-170 w-180 shrink-0" aria-hidden="true">
      <div
        class="pointer-events-none absolute top-1/2 left-1/2 size-240 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/10 blur-40"
      />
      <span
        v-for="card in FAN"
        :key="card.key"
        class="absolute inset-0 m-auto h-145 w-100 overflow-hidden rounded-8 shadow-2xl"
        :style="fanStyle(card)"
      >
        <span class="relative block h-full w-full overflow-hidden">
          <APicture
            v-if="props.cardBack"
            :src="props.cardBack"
            provider="none"
            class="size-full rounded-none"
            alt=""
          />
          <span
            v-else
            class="absolute inset-0 flex items-center justify-center"
            :style="{ background: backColor }"
          >
            <span class="rounded-3 absolute inset-4 border border-black/20" />
            <span class="size-24 rounded-full border-2 border-black/25" />
            <span class="h-2 w-30 rotate-45 rounded-full bg-black/25" />
          </span>
        </span>
      </span>
    </div>

    <div class="relative flex flex-col items-center gap-8">
      <h3 class="text-26 text-ink font-medium">Карты не найдены</h3>
      <p class="text-16 text-dim">По выбранным фильтрам нет подходящих карт</p>
    </div>

    <AButton
      variant="gold"
      class="mt-16"
      data-deck-empty-reset
      @click="emit('reset')"
    >
      Сбросить фильтры
    </AButton>
  </div>
</template>

<script setup>
// Заглушка колоды: фильтры не нашли ни одной карты
import APicture from '~/components/atoms/APicture.vue';
import AButton from '~/components/atoms/AButton.vue';

const props = defineProps({
  /** Адрес рубашки колоды героя; пусто — рисуем цвет героя. */
  cardBack: { type: String, default: '' },
  /** Цвет героя из пака — фон рубашки, пока своей картинки нет. */
  color: { type: String, default: '' },
});

const emit = defineEmits(['reset']);

// Ступени веера: правая карта сверху, средняя и левая уходят назад.
const FAN = [
  { key: 'left', x: -22, y: 0, rotate: -12, z: 1 },
  { key: 'middle', x: 0, y: 0, rotate: 0, z: 2 },
  { key: 'right', x: 22, y: 0, rotate: 12, z: 3 },
];

const backColor = computed(() => props.color || 'var(--color-surface-2)');

const fanStyle = card => ({
  zIndex: card.z,
  transform: `translate(calc(var(--spacing) * ${card.x}), calc(var(--spacing) * ${card.y})) rotate(${card.rotate}deg)`,
});
</script>
