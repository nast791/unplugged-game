<template>
  <div class="flex min-h-full w-full flex-col gap-16">
    <div class="flex w-full shrink-0 items-start gap-40">
      <APicture
        v-if="heroPortrait"
        :src="heroPortrait"
        provider="none"
        protected
        :alt="name"
        preset="heroArt"
        class="size-500 shrink-0"
      />

      <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-16 self-stretch">
        <HeroStatsTable :fighters="fighters" :live="props.live" class="min-w-0 shrink-0" />

        <div class="flex flex-col gap-16">
          <div class="flex flex-col gap-16">
            <section v-if="skill" class="flex flex-col gap-8">
              <h2 class="text-20 text-gold-soft font-medium tracking-[0.02em]">
                {{ skill.title }}
              </h2>
              <p class="text-16 text-ink leading-[1.4] tracking-[0.02em] whitespace-pre-line">
                {{ skill.text }}
              </p>
            </section>

            <HeroItemsList
              v-if="items.length"
              :items="items"
              :state-mode="props.live ? 'current' : 'all'"
            />

            <div v-if="terrains.length" class="flex flex-wrap items-center gap-8">
              <span class="text-14 text-dim">Земли:</span>
              <span
                v-for="terrain in terrains"
                :key="terrain"
                class="border-line/70 bg-surface/60 rounded-4 flex items-center gap-6 border-2 px-10 py-4"
              >
                <span
                  class="border-line/70 size-10 shrink-0 rounded-full border"
                  :style="{ background: colorOf(terrain) }"
                  aria-hidden="true"
                />
                <span class="text-14 text-ink">{{ nameOf(terrain) }}</span>
              </span>
            </div>

            <div v-if="statuses.length" class="flex flex-wrap items-center gap-8">
              <span class="text-14 text-dim">Может наложить статусы:</span>
              <ATooltip v-for="status in statuses" :key="status.id" :text="status.text">
                <span
                  class="border-line/70 bg-surface/60 rounded-4 flex items-center gap-6 border-2 px-10 py-4"
                >
                  <!-- картинка статуса, та же, что на доске; крупнее строки текста, иначе не читается -->
                  <APicture
                    :src="status.art"
                    provider="none"
                    :alt="status.title"
                    class="size-32 shrink-0 rounded-full"
                  />
                  <span class="text-14 text-ink">{{ status.title }}</span>
                </span>
              </ATooltip>
            </div>
          </div>
        </div>
      </div>
    </div>

    <section :class="[panel.panel_frame, 'mt-auto h-126 w-full shrink-0']">
      <div :class="[panel.panel_body, 'flex h-full min-h-0 flex-col overflow-hidden']">
        <AScroll class="min-h-0 flex-1">
          <p class="text-16 text-ink leading-[1.4] whitespace-pre-line pt-16 pr-24 pb-16 pl-16">
            {{ loreText }}
          </p>
        </AScroll>
      </div>
    </section>
  </div>
</template>

<script setup>
// Карточка героя - вкладка Обзор
import APicture from '~/components/atoms/APicture.vue';
import AScroll from '~/components/atoms/AScroll.vue';
import ATooltip from '~/components/atoms/ATooltip.vue';
import HeroItemsList from '~/components/heroes/HeroItemsList.vue';
import HeroStatsTable from '~/components/heroes/HeroStatsTable.vue';
import { useStatuses } from '~/composables/api/statuses.js';
import { useTerrains } from '~/composables/api/terrains.js';
import { useHero } from '~/composables/heroes/useHero.js';
import { useUI } from '~/composables/ui/useUI';

const props = defineProps({
  hero: { type: Object, required: true },
  /** `true` — карточка в партии: живые числа, павшие бойцы и реальные состояния предметов. */
  live: { type: Boolean, default: false },
});

const { colorOf, nameOf } = useTerrains();
const { statusOf } = useStatuses();
const { name, heroPortrait } = useHero(() => props.hero);
const { styles: panel } = useUI('heroPanel');

const fighters = computed(() => props.hero.fighters ?? []);
const skill = computed(() => props.hero.skill ?? null);
const items = computed(() => props.hero.items ?? []);
const terrains = computed(() => props.hero.terrainAffinity ?? []);
const statuses = computed(() => (props.hero.statuses ?? []).map(statusOf).filter(Boolean));
// Лор появится с контентом героя; пока показываем честную заглушку
const loreText = computed(() => props.hero.lore || 'Здесь появится лорное описание героя.');
</script>
