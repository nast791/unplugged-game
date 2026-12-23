<template>
  <article
    class="achievement-plate rounded-8 relative flex min-w-0 flex-col overflow-hidden md:min-h-120 md:flex-row"
    :class="[
      completed ? 'achievement-plate--completed' : '',
      completed && props.highlighted ? 'achievement-plate--featured' : '',
    ]"
  >
    <div class="relative z-10 flex min-w-0 flex-1 items-center gap-28 px-24 py-16">
      <div class="flex size-88 shrink-0 items-center justify-center">
        <APicture
          v-if="props.achievement.image"
          :src="props.achievement.image"
          provider="none"
          preset="heroArt"
          :alt="props.achievement.title"
          class="size-full"
        />
      </div>

      <div class="flex min-w-0 flex-1 flex-col gap-8">
        <h2 class="text-24 leading-none font-medium break-words text-[#f2f0ec]">
          {{ props.achievement.title }}
        </h2>
        <p class="text-16 leading-[1.3] break-words text-ash">
          {{ props.achievement.description }}
        </p>

        <div v-if="showProgress" class="mt-2 flex items-center gap-12">
          <span class="h-6 min-w-0 flex-1 overflow-hidden rounded-full bg-[#2b2e31]">
            <span
              class="achievement-progress-fill block h-full rounded-full bg-gradient-to-r from-[#8d9195] via-[#c8cacc] to-[#94989b]"
              :style="{ width: `${percent}%` }"
            />
          </span>
          <span class="text-14 lining-nums shrink-0 text-[#bdb9b3]">
            {{ current }} / {{ target }}
          </span>
        </div>
      </div>
    </div>

    <div class="relative z-10 flex w-full shrink-0 justify-end px-24 py-16 md:w-480">
      <div v-if="completed" class="flex items-center self-end gap-10 whitespace-nowrap">
        <Icon name="lucide:check" class="text-cream size-24 shrink-0" aria-hidden="true" />
        <span class="text-16 leading-none text-ash">Выполнено</span>
        <template v-if="dateLabel">
          <span class="bg-cream size-6 shrink-0 rounded-full" aria-hidden="true" />
          <span class="text-16 lining-nums leading-none text-ash">{{ dateLabel }}</span>
        </template>
      </div>

      <div v-else class="flex flex-col items-end justify-center gap-10">
        <span v-if="currency" class="inline-flex shrink-0 items-center gap-6">
          <APicture
            :src="CURRENCY_ART"
            provider="none"
            preset="heroArt"
            alt=""
            aria-hidden="true"
            class="size-24 shrink-0"
          />
          <span class="text-ink lining-nums text-16 leading-none font-medium">
            +{{ currency }}
          </span>
        </span>

        <AAchievementBadge v-if="rewardTitle" class="shrink-0">
          <span class="inline-flex items-center gap-6 text-16 leading-none whitespace-nowrap">
            <span class="text-gold-light">Титул:</span>
            <span class="text-ink">{{ rewardTitle }}</span>
          </span>
        </AAchievementBadge>
      </div>
    </div>
  </article>
</template>

<script setup>
// Плашка достижения
import { ACHIEVEMENT_STATUSES } from '#shared/constants/achievements.js';
import AAchievementBadge from '~/components/atoms/AAchievementBadge.vue';
import APicture from '~/components/atoms/APicture.vue';
import { CURRENCY_ART } from '~/constants/currency.js';
import { achievementPercent, formatAchievementDate } from '~/composables/ui/useAchievements.js';

const props = defineProps({
  achievement: { type: Object, required: true },
  highlighted: { type: Boolean, default: false },
});

const completed = computed(
  () => props.achievement?.status === ACHIEVEMENT_STATUSES.completed,
);
const dateLabel = computed(() => formatAchievementDate(props.achievement?.completedAt));
const currency = computed(() => Number(props.achievement?.reward?.currency) || 0);
const rewardTitle = computed(() => props.achievement?.reward?.title ?? '');
const current = computed(() => Number(props.achievement?.counter?.current) || 0);
const target = computed(() => Number(props.achievement?.counter?.target) || 0);
const percent = computed(() => achievementPercent(props.achievement));
const showProgress = computed(() => !completed.value && target.value > 0);
</script>
