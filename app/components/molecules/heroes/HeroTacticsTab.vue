<template>
  <div class="flex flex-col gap-20" data-hero-tactics>
    <div class="flex flex-wrap items-center justify-between gap-16">
      <div class="flex items-center gap-10">
        <span class="text-14 text-dim">Сложность:</span>
        <span
          v-if="stars"
          class="flex items-center gap-2"
          :aria-label="`Сложность ${stars} из 5`"
        >
          <Icon
            v-for="star in stars"
            :key="star"
            name="mdi:star"
            class="text-gold-soft size-20! shrink-0"
            aria-hidden="true"
          />
        </span>
        <span v-else class="text-14 text-dim">—</span>
      </div>

      <div class="flex flex-wrap items-center gap-8">
        <span
          v-if="statusChips.length"
          class="rounded-5 border-line/40 bg-[#2A353C] text-15 text-ink flex items-center gap-10 border-2 px-14 py-6"
        >
          <span class="text-dim">Статусы:</span>
          <span v-for="chip in statusChips" :key="chip.id">{{ chip.label }}</span>
        </span>

        <span
          v-if="terrainChips.length"
          class="rounded-5 border-line/40 bg-[#2A353C] text-15 text-ink flex items-center gap-10 border-2 px-14 py-6"
        >
          <span class="text-dim">Земли:</span>
          <span v-for="chip in terrainChips" :key="chip.id">{{ chip.label }}</span>
        </span>
      </div>
    </div>

    <section :class="panel.panel_frame">
      <div :class="[panel.panel_body, 'flex flex-col gap-10 p-16']">
        <h3 class="text-20 text-ink font-medium">Роль и стиль игры</h3>
        <p class="text-16 text-ink leading-[1.4] whitespace-pre-line">
          {{ role || 'Стратегия героя ещё не описана.' }}
        </p>
      </div>
    </section>

    <section v-if="strategies.length" class="mt-8 flex flex-col gap-10">
      <div class="mb-4 flex items-center gap-10">
        <Icon
          name="mdi:compass-outline"
          class="text-gold-soft size-32! shrink-0 drop-shadow-[0_0_calc(var(--spacing)*4)_rgba(216,180,124,0.45)]"
          aria-hidden="true"
        />
        <h3 class="text-20 text-ink shrink-0 font-semibold">Ключевые стратегии</h3>
      </div>

      <article
        v-for="strategy in strategies"
        :key="strategy.id"
        class="from-[#3a484d] via-[#6b7d81] to-[#c9cfca] rounded-6 bg-gradient-to-br p-2"
      >
        <div
          class="from-[#232c30] via-[#191f23] to-[#20262b] rounded-5 flex flex-col gap-8 bg-gradient-to-b p-16"
        >
          <h4 class="text-18 text-ink font-semibold">{{ strategy.title }}</h4>
          <p class="text-16 text-dim leading-[1.4]">{{ strategy.text }}</p>
        </div>
      </article>
    </section>
  </div>
</template>

<script setup>
// Вкладка «Тактика»: сложность, метки героя, роль/стиль и ключевые стратегии
import { useStatuses } from '~/composables/api/statuses.js';
import { useTerrains } from '~/composables/api/terrains.js';
import { useUI } from '~/composables/ui/useUI';

const props = defineProps({
  /** Модель карточки героя: `difficulty`, `tactics`, `statuses`, `terrainAffinity`, `tags`. */
  hero: { type: Object, required: true },
});

const { styles: panel } = useUI('heroPanel');
const { colorOf, nameOf } = useTerrains();
const { statusOf } = useStatuses();

const stars = computed(() => Math.max(0, Math.min(5, Number(props.hero.difficulty) || 0)));
const role = computed(() => props.hero.tactics?.role ?? '');
const strategies = computed(() => props.hero.tactics?.strategies ?? []);

const statusChips = computed(() =>
  (props.hero.statuses ?? []).map(id => ({
    id: String(id),
    label: statusOf(id)?.title ?? String(id),
  })),
);

const terrainChips = computed(() =>
  (props.hero.terrainAffinity ?? []).map(id => ({
    id: String(id),
    label: nameOf(id) ?? String(id),
    color: colorOf(id),
  })),
);
</script>
