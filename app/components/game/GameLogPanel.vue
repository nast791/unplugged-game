<template>
  <aside
    v-if="open"
    ref="panelRef"
    aria-label="Журнал партии"
    :style="panelWidth ? { width: `${panelWidth}px` } : undefined"
    class="pointer-events-auto bg-app/75 border-line/70 relative z-[95] flex min-h-0 w-fit max-w-[calc(100vw-28px)] flex-1 flex-col overflow-hidden rounded-10 border-2 shadow-2xl backdrop-blur-16"
  >
    <header class="relative shrink-0 pt-10">
      <div ref="tabsRow" class="px-2">
        <ATabs
          v-model="tab"
          :items="tabs"
          preset="heroCardTabs"
          indicator
          :ui="{
            tabs_list: 'gap-2',
            tabs_trigger: 'shrink-0 px-10 text-14',
          }"
        />
      </div>
      <span
        class="from-info/25 to-pink/25 block h-2 w-full shrink-0 bg-gradient-to-br via-white/10"
        aria-hidden="true"
      />
    </header>

    <AScroll
      ref="scrollRef"
      preset="scrollBattleSteps"
      class="w-0 min-w-full"
      @scroll="onScroll"
    >
      <div class="flex flex-col gap-10 px-12 py-8">
        <GameLogEntry
          v-for="row in visibleRows"
          :key="row.entry.id"
          :entry="row.entry"
          :show-round-divider="row.showRoundDivider"
        />
        <div v-if="!visibleEntries.length" class="text-dim px-6 py-8 text-14">Пока пусто</div>
      </div>
    </AScroll>
  </aside>
</template>

<script setup>
import AScroll from '~/components/atoms/AScroll.vue';
import ATabs from '~/components/atoms/ATabs.vue';
import GameLogEntry from '~/components/game/GameLogEntry.vue';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { filterGameLog, useGameLog } from '~/composables/game/useGameLog.js';

const { view } = useGameSession();
const { open, tab, tabs } = useGameLog();

const entries = computed(() => view.value?.log?.entries ?? []);
const visibleEntries = computed(() => filterGameLog(entries.value, tab.value));
const visibleRows = computed(() => {
  let hasRound = false;
  return visibleEntries.value.map(entry => {
    const round = entry.kind === 'round';
    const row = { entry, showRoundDivider: round && hasRound };
    if (round) hasRound = true;
    return row;
  });
});

const panelRef = ref(null);
const tabsRow = ref(null);
const panelWidth = ref(0);
const scrollRef = ref(null);
const stick = ref(true);

// ширину задаёт строка вкладок, контент её не раздвигает
const measurePanel = async () => {
  await nextTick();
  const panel = panelRef.value;
  const row = tabsRow.value;
  if (!panel || !row || typeof window === 'undefined') return;
  const triggers = [...row.querySelectorAll('[role="tab"]')];
  if (!triggers.length) return;
  const first = triggers[0];
  const last = triggers[triggers.length - 1];
  const tabsWidth = last.offsetLeft + last.offsetWidth - first.offsetLeft;
  if (tabsWidth <= 0) return;
  const rowStyle = getComputedStyle(row);
  const padding =
    (parseFloat(rowStyle.paddingLeft) || 0) + (parseFloat(rowStyle.paddingRight) || 0);
  const panelStyle = getComputedStyle(panel);
  const border =
    (parseFloat(panelStyle.borderLeftWidth) || 0) +
    (parseFloat(panelStyle.borderRightWidth) || 0);
  panelWidth.value = Math.ceil(tabsWidth + padding + border);
};

const scrollToBottom = async () => {
  await nextTick();
  const exposed = scrollRef.value?.viewportElement ?? null;
  const viewport = exposed?.value ?? exposed;
  if (viewport) viewport.scrollTop = viewport.scrollHeight;
};

const onScroll = payload => {
  stick.value = payload?.atBottom === true;
};

watch(
  () => visibleEntries.value.length,
  async () => {
    if (!stick.value) return;
    await scrollToBottom();
  },
);

watch(tab, async () => {
  stick.value = true;
  await scrollToBottom();
});

watch(open, async value => {
  if (!value) return;
  stick.value = true;
  await measurePanel();
  await scrollToBottom();
});

const onResize = () => {
  if (open.value) void measurePanel();
};

onMounted(async () => {
  window.addEventListener('resize', onResize);
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    document.fonts.ready.then(() => {
      if (open.value) void measurePanel();
    });
  }
  if (!open.value) return;
  await measurePanel();
  await scrollToBottom();
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize);
});
</script>
