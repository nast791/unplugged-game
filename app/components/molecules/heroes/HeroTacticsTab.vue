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

    <section v-if="strategies.length" class="flex flex-col gap-10">
      <h3 class="text-20 text-ink font-semibold">Ключевые стратегии</h3>

      <article
        v-for="strategy in strategies"
        :key="strategy.id"
        class="rounded-6 border-line/70 bg-surface/50 flex flex-col gap-8 border-2 p-16"
      >
        <h4 class="text-16 text-ink font-semibold">{{ strategy.title }}</h4>
        <p class="text-14 text-dim leading-[1.4]">{{ strategy.text }}</p>

        <div v-if="chips.length" class="flex flex-wrap items-center gap-8">
          <span
            v-for="chip in chips"
            :key="chip.key"
            class="rounded-4 border-line/60 bg-surface/60 text-13 text-ink flex items-center gap-6 border-2 px-10 py-4"
          >
            <span
              v-if="chip.color"
              class="size-8 shrink-0 rounded-full"
              :style="{ background: chip.color }"
              aria-hidden="true"
            />
            <Icon v-else-if="chip.icon" :name="chip.icon" class="text-dim size-14! shrink-0" />
            {{ chip.label }}
          </span>
        </div>
      </article>
    </section>
  </div>
</template>

<script setup>
// Вкладка «Тактика»: сложность, метки героя, роль/стиль и ключевые стратегии из пака
import { CARD_TAGS } from '~/constants/cards.js';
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

const tagChips = computed(() =>
  (props.hero.tags ?? []).map(tag => ({
    key: `tag:${tag.id}`,
    label: String(tag.name ?? tag.id),
    icon: CARD_TAGS[String(tag.id)]?.icon ?? 'lucide:tag',
  })),
);

const chips = computed(() => [
  ...terrainChips.value.map(chip => ({ ...chip, key: `terrain:${chip.id}` })),
  ...statusChips.value.map(chip => ({ ...chip, key: `status:${chip.id}` })),
  ...tagChips.value,
]);
</script>
