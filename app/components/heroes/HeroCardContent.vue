<template>
  <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
    <HeroCardHeader
      v-model="activeTab"
      :hero="props.hero"
      :show-lock="props.showLock"
      :actions="hasActions"
    >
      <template #actions>
        <slot name="actions" />
      </template>
    </HeroCardHeader>

    <div class="relative flex min-h-0 flex-1 flex-col">
      <AScroll
        ref="scrollRef"
        class="min-h-0 flex-1"
        :scrollbar="scrollState.scrollable"
        :ui="activeTab === 'deck' ? { scroll_viewport: '[&>div]:h-full' } : {}"
        @scroll="onScroll"
      >
        <div :class="activeTab === 'deck' ? 'flex min-h-full flex-col p-24' : 'p-24'">
          <HeroOverviewTab
            v-if="activeTab === 'overview'"
            :hero="props.hero"
            :live="props.live"
          />
          <HeroDeckTab v-else-if="activeTab === 'deck'" :hero="props.hero" />
          <HeroTacticsTab v-else-if="activeTab === 'tactics'" :hero="props.hero" />
          <HeroSettingsTab v-else-if="activeTab === 'settings'" :hero="props.hero" />
        </div>
      </AScroll>

      <div
        v-if="activeTab === 'deck' && scrollState.scrollable && !scrollState.atBottom"
        class="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-80 bg-gradient-to-t from-app via-app/60 to-transparent"
        data-deck-fade
        aria-hidden="true"
      />

      <div v-if="activeTab === 'overview'" class="absolute top-0 left-24 z-10 flex items-start gap-8">
        <HeroFlag
          v-for="flag in flagViews"
          :key="flag.key"
          :icon="flag.icon"
          :label="flag.label"
          :value="flag.value"
          :base="flag.base"
          :changed="flag.changed"
          :hint="flag.hint"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
// Содержимое карточки героя: шапка с вкладками, обзор, тактика, колода и настройки. Одно на страницу героев и окно партии
import AScroll from '~/components/atoms/AScroll.vue';
import HeroCardHeader from '~/components/heroes/HeroCardHeader.vue';
import HeroDeckTab from '~/components/heroes/HeroDeckTab.vue';
import HeroFlag from '~/components/heroes/HeroFlag.vue';
import HeroOverviewTab from '~/components/heroes/HeroOverviewTab.vue';
import HeroSettingsTab from '~/components/heroes/HeroSettingsTab.vue';
import HeroTacticsTab from '~/components/heroes/HeroTacticsTab.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';

/** Флажки карточки: ключ в модели, иконка, подпись и подсказка. Порядок — как на карточке, слева направо. */
const FLAG_VIEWS = [
  { key: 'actions', label: 'Лимит действий', icon: 'mdi:flash', hint: TOOLTIPS.heroFlag.actions() },
  { key: 'hand', label: 'Лимит руки', icon: 'mdi:cards', hint: TOOLTIPS.heroFlag.hand() },
];

const props = defineProps({
  /** Модель карточки (`heroCardModel`). */
  hero: { type: Object, required: true },
  /** `true` — карточка в партии: живые числа, павшие бойцы, реальные состояния предметов. */
  live: { type: Boolean, default: false },
  /** Замок у имени: на витрине есть, в окне партии не нужен. */
  showLock: { type: Boolean, default: true },
});

const activeTab = ref('overview');

const slots = useSlots();
const hasActions = computed(() => Boolean(slots.actions));

const scrollRef = ref(null);
const scrollState = reactive({ scrollable: false, atBottom: true });
const onScroll = state => {
  scrollState.scrollable = state.scrollable;
  scrollState.atBottom = state.atBottom;
};

// смена вкладки меняет высоту содержимого: пересчитываем скролл, чтобы затухание не висело зря
watch(activeTab, () => nextTick(() => scrollRef.value?.remeasure()));

const flagViews = computed(() =>
  FLAG_VIEWS.filter(view => props.hero.flags?.[view.key]).map(view => ({
    ...view,
    ...props.hero.flags[view.key],
  })),
);
</script>
