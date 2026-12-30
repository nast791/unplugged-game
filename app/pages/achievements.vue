<template>
  <section class="relative flex min-h-0 flex-1 flex-col px-24 pb-24 pt-20">
    <div class="flex flex-wrap items-center justify-between gap-16 pb-24">
      <div class="flex items-center gap-12">
        <h1
          class="text-30 leading-none font-normal tracking-[0.12em] text-ink uppercase"
        >
          Достижения
        </h1>
        <AHelp :text="TOOLTIPS.achievements.help()" label="Подсказка: достижения" />
      </div>

      <div class="flex flex-wrap items-center gap-16">
        <span v-if="counts.total" class="text-16 text-gold-pale lining-nums">
          Выполнено: {{ counts.completed }} из {{ counts.total }}
        </span>

        <div
          class="flex flex-wrap items-center gap-8"
          role="group"
          aria-label="Фильтр достижений"
        >
          <AButton
            v-for="item in ACHIEVEMENT_FILTERS"
            :key="item.id"
            variant="ghost"
            class="achievement-filter h-42 rounded-20 px-24 py-0 text-16"
            :class="
              filter === item.id
                ? 'achievement-filter--active text-gold-light hover:text-gold-light'
                : ''
            "
            :aria-pressed="filter === item.id"
            @click="filter = item.id"
          >
            {{ item.label }}
          </AButton>
        </div>
      </div>
    </div>

    <p
      v-if="error"
      class="text-dim flex flex-1 items-center justify-center text-center text-18"
    >
      Не удалось загрузить достижения — попробуйте ещё раз.
    </p>

    <AScroll v-else-if="items.length" class="min-h-0 flex-1">
      <div class="flex flex-col gap-16 pr-4 pb-2">
        <AchievementCard
          v-for="item in items"
          :key="item.id"
          :achievement="item"
          :highlighted="item.id === highlightedId"
        />
      </div>
    </AScroll>
  </section>
</template>

<script setup>
// Страница достижений
import {
  ACHIEVEMENT_FILTERS,
  DEFAULT_ACHIEVEMENT_FILTER,
} from '#shared/constants/achievements.js';
import AButton from '~/components/atoms/AButton.vue';
import AHelp from '~/components/atoms/AHelp.vue';
import AScroll from '~/components/atoms/AScroll.vue';
import AchievementCard from '~/components/achievements/AchievementCard.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { useProfileAchievements } from '~/composables/api/achievements.js';
import { latestCompletedAchievementId } from '~/composables/achievements/useAchievements.js';
import { useProfile } from '~/composables/profile/useProfile';

const { load: loadProfile } = useProfile();
const filter = ref(DEFAULT_ACHIEVEMENT_FILTER);
const query = useProfileAchievements(filter);

const items = computed(() => query.data.value?.items ?? []);
const error = computed(() => Boolean(query.error.value));
const loading = computed(() => query.isPending.value);
const highlightedId = computed(() => latestCompletedAchievementId(items.value));

const counts = ref({ total: 0, completed: 0, incomplete: 0 });
watch(
  query.data,
  value => {
    if (value?.counts) counts.value = value.counts;
  },
  { immediate: true },
);

onMounted(loadProfile);
</script>
