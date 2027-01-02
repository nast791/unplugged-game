<template>
  <div
    class="flex h-[calc(90dvh_-_392*var(--spacing))] min-h-0 w-full flex-col gap-8"
  >
    <div class="flex items-center gap-8">
      <div
        class="flex min-w-0 flex-1 flex-wrap items-center gap-2 py-1"
        role="group"
        aria-label="Фильтр журнала"
      >
        <AButton
          v-for="item in tabs"
          :key="item.id"
          variant="ghost"
          :class="filterButtonClass(typeTab === item.id)"
          :aria-pressed="typeTab === item.id"
          @click="typeTab = item.id"
        >
          {{ item.label }}
        </AButton>

        <template v-if="heroOptions.length > 1">
          <span class="bg-line/70 mx-2 h-20 w-1 shrink-0" aria-hidden="true" />

          <AButton
            v-for="option in heroOptions"
            :key="option.id"
            variant="ghost"
            :class="filterButtonClass(selectedPlayers.includes(option.id))"
            :aria-pressed="selectedPlayers.includes(option.id)"
            @click="togglePlayer(option.id)"
          >
            {{ option.label }}
          </AButton>
        </template>
      </div>

      <ADropdown
        :items="exportItems"
        :side-offset="2"
        :ui="{ dropdown_item: exportItemClass }"
        @select="onExport"
      >
        <template #trigger>
          <AButton
            icon
            variant="ghost"
            class="size-36 shrink-0 p-0"
            aria-label="Скачать журнал"
            title="Скачать журнал"
          >
            <Icon name="lucide:download" class="size-20" aria-hidden="true" />
          </AButton>
        </template>
      </ADropdown>
    </div>

    <section v-if="eventViews.length" class="shrink-0" data-log-key-events>
      <button
        type="button"
        class="flex w-full items-center gap-8 py-2 text-left"
        :aria-expanded="keyEventsOpen"
        @click="keyEventsOpen = !keyEventsOpen"
      >
        <Icon
          :name="keyEventsOpen ? 'lucide:chevron-down' : 'lucide:chevron-right'"
          class="text-gold-light size-16 shrink-0"
          aria-hidden="true"
        />
        <span class="text-14 text-gold-light font-semibold tracking-[0.04em]">
          Ключевые события
        </span>
      </button>

      <ul v-if="keyEventsOpen" class="mt-2 flex flex-col gap-4 px-1">
        <li v-for="event in eventViews" :key="event.id" class="flex items-start gap-8">
          <Icon
            :name="event.icon"
            :class="['mt-1 size-18 shrink-0', event.tone]"
            aria-hidden="true"
          />
          <span class="text-14 text-white leading-[1.3]">
            <span class="text-gold-light">{{ event.label }}:</span> {{ event.text }}
          </span>
        </li>
      </ul>
    </section>

    <AScroll
      ref="scrollRef"
      class="-mr-24 min-h-0 flex-1"
      preset="scrollMatchStats"
      :ui="{
        scroll_root: 'relative flex min-h-0 max-h-none flex-1 flex-col overflow-hidden',
        scrollbar_y: 'my-0 flex w-1 justify-center rounded-8 bg-app/40 transition-colors',
      }"
      @scroll="onScroll"
    >
      <div class="flex flex-col gap-12 pr-24 pb-24">
        <section v-for="(group, index) in groups" :key="group.round?.id ?? `start-${index}`">
          <div v-if="group.round">
            <div v-if="index > 0" class="hint-divider hint-divider--silver mb-8" />
            <button
              type="button"
              class="flex w-full items-center gap-8 py-2 text-left"
              :aria-expanded="!isCollapsed(group)"
              @click="toggleRound(group.round.id)"
            >
              <Icon
                :name="isCollapsed(group) ? 'lucide:chevron-right' : 'lucide:chevron-down'"
                class="text-gold-light size-16 shrink-0"
                aria-hidden="true"
              />
              <span class="text-14 text-gold-light font-semibold tracking-[0.04em]">
                {{ group.round.text }}
              </span>
            </button>
          </div>

          <div
            v-if="!group.round || !isCollapsed(group)"
            class="mt-2 flex flex-col gap-10"
          >
            <GameLogEntry v-for="entry in group.entries" :key="entry.id" :entry="entry" />
          </div>
        </section>

        <p v-if="!groups.length" class="text-dim px-6 py-8 text-14">Пока пусто</p>
      </div>
    </AScroll>
  </div>
</template>

<script setup>
// Вкладка журнала в окне итогов; читает живой state, поэтому в окне поражения обновляется вместе с партией
import ADropdown from '~/components/atoms/ADropdown.vue';
import AButton from '~/components/atoms/AButton.vue';
import AScroll from '~/components/atoms/AScroll.vue';
import GameLogEntry from '~/components/game/GameLogEntry.vue';
import {
  GAME_LOG_KEY_EVENTS,
  GAME_LOG_TABS,
  gameLogRounds,
} from '~/composables/game/useGameLog.js';
import {
  GAME_LOG_EXPORT_FORMATS,
  downloadGameLog,
} from '~/composables/game/useGameLogExport.js';
import { useGameSession } from '~/composables/game/useGameSession.js';

const props = defineProps({
  results: { type: Object, default: null },
});

const { view, gameId } = useGameSession();

const tabs = GAME_LOG_TABS;
const typeTab = ref('all');
const selectedPlayers = ref([]);
const collapsed = reactive(new Set());
const keyEventsOpen = ref(false);
const exportItems = GAME_LOG_EXPORT_FORMATS;
const exportItemClass =
  'flex cursor-pointer items-center gap-12 rounded-2 px-12 py-8 text-16 text-ink outline-none select-none data-[highlighted]:bg-surface-2 data-[highlighted]:text-ink data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40';

const filterButtonClass = active => [
  'achievement-filter h-36 shrink-0 rounded-6 px-12 py-0 text-14 whitespace-nowrap',
  active ? 'achievement-filter--active text-gold-light hover:text-gold-light' : '',
];

const entries = computed(() => view.value?.log?.entries ?? []);
const eventViews = computed(() =>
  (view.value?.log?.keyEvents ?? []).map(event => {
    const meta = GAME_LOG_KEY_EVENTS[event.type] ?? {};
    return {
      ...event,
      label: meta.label ?? String(event.type ?? ''),
      icon: meta.icon ?? 'lucide:flag',
      tone: meta.tone ?? 'text-gold-light',
    };
  }),
);

const heroOptions = computed(() => {
  const players = view.value?.players ?? [];
  const byId = new Map(players.map(player => [String(player.id), player]));
  const resultPlayers = props.results?.players ?? [];
  const source = resultPlayers.length
    ? resultPlayers.map(entry => ({
        id: String(entry.playerId),
        fallback: entry.heroName ?? String(entry.playerId),
      }))
    : players.map(player => ({
        id: String(player.id),
        fallback: player.name ?? String(player.id),
      }));

  return source.map(({ id, fallback }) => {
    const player = byId.get(id);
    const heroes = [...(player?.fighters ?? []), ...(player?.lost ?? [])]
      .filter(fighter => fighter.type === 'hero')
      .map(fighter => String(fighter.name ?? fighter.id))
      .filter(Boolean);
    return {
      id,
      label: [...new Set([...heroes, fallback].filter(Boolean))].join(' / '),
    };
  });
});

const groups = computed(() =>
  gameLogRounds(entries.value, { tab: typeTab.value, playerIds: selectedPlayers.value }),
);

const scrollRef = ref(null);
const stick = ref(true);

const scrollToBottom = async () => {
  await nextTick();
  const exposed = scrollRef.value?.viewportElement ?? null;
  const viewport = exposed?.value ?? exposed;
  if (viewport) viewport.scrollTop = viewport.scrollHeight;
};

const onScroll = payload => {
  stick.value = payload?.atBottom === true;
};

const togglePlayer = id => {
  selectedPlayers.value = selectedPlayers.value.includes(id)
    ? selectedPlayers.value.filter(item => item !== id)
    : [...selectedPlayers.value, id];
};

const isCollapsed = group => (group.round ? collapsed.has(group.round.id) : false);

const toggleRound = id => {
  if (collapsed.has(id)) collapsed.delete(id);
  else collapsed.add(id);
};

const onExport = item => {
  downloadGameLog(view.value?.log ?? null, item.id, { gameId: gameId.value });
};

watch(
  () => entries.value.length,
  async () => {
    if (!stick.value) return;
    await scrollToBottom();
  },
);

watch([typeTab, () => selectedPlayers.value.join('|')], async () => {
  stick.value = true;
  await scrollToBottom();
});

watch(
  () => view.value?.id,
  () => {
    selectedPlayers.value = [];
    typeTab.value = 'all';
    collapsed.clear();
    keyEventsOpen.value = false;
  },
);

onMounted(async () => {
  await scrollToBottom();
});
</script>
