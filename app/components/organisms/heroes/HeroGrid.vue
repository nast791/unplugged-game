<template>
  <section class="relative z-10 flex min-h-0 w-544 shrink-0 flex-col">
    <AScroll ref="scroll" class="min-h-0" :scrollbar="false" @scroll="onScroll">
      <div
        class="flex flex-col items-center px-20 py-16 select-none"
        @pointerdown="handlers.onPointerdown"
        @click.capture="handlers.onClickCapture"
      >
        <div
          v-for="row in rows"
          :key="row.id"
          class="relative flex w-504 justify-start gap-8"
          :class="[row.id > 0 && '-mt-28', row.size === 3 && 'pl-64', hasActive(row) && 'z-20']"
        >
          <HeroHex
            v-for="hero in row.heroes"
            :key="hero.key"
            :hero="hero"
            :active="hero.key === props.selectedKey"
            @select="emit('select', $event)"
          />
        </div>
      </div>
    </AScroll>
  </section>
</template>

<script setup>
// Сетка гексов
import AScroll from '~/components/atoms/AScroll.vue';
import HeroHex from '~/components/molecules/heroes/HeroHex.vue';
import { useDragScroll } from '~/composables/ui/useDragScroll.js';

const props = defineProps({
  heroes: { type: Array, default: () => [] },
  selectedKey: { type: String, default: '' },
});

const emit = defineEmits(['select', 'fog']);

const ROW_SIZES = [3, 4];

const scroll = ref(null);

const viewport = () => scroll.value?.viewportElement ?? null;
const { handlers } = useDragScroll(viewport, { threshold: 6 });

const rows = computed(() => {
  const list = props.heroes ?? [];
  const result = [];
  let index = 0;
  let rowIndex = 0;

  while (index < list.length) {
    const size = ROW_SIZES[rowIndex % ROW_SIZES.length];
    result.push({ id: rowIndex, size, heroes: list.slice(index, index + size) });
    index += size;
    rowIndex += 1;
  }

  return result;
});

const hasActive = row => row.heroes.some(hero => hero.key === props.selectedKey);

const onScroll = ({ atTop, atBottom }) => {
  emit('fog', { top: !atTop, bottom: !atBottom });
};
</script>
