<template>
  <div
    class="bg-table text-ink relative flex h-full min-h-0 flex-col bg-cover bg-center"
    :style="backgroundStyle"
  >
    <main class="relative min-h-0 flex-1 overflow-hidden">
      <GameBoard
        class="absolute inset-0"
        :interactive="props.boardInteractive"
        hp-badges
        :fit-units="64"
        @select-node="onCellClick"
        @select-fighter="onFighterClick"
      />

      <HintsWindow :text="props.hintText" :tone="props.hintTone" />

      <div class="pointer-events-none absolute top-12 left-14 z-30 flex items-center gap-8">
        <NuxtLink
          to="/"
          class="pointer-events-auto inline-flex"
          aria-label="UnPlugged — на главную"
        >
          <BrandLogo class="h-28 w-auto" />
        </NuxtLink>
      </div>

      <div
        class="pointer-events-none absolute inset-x-0 top-88 z-20 flex flex-col items-center gap-8 px-24"
      >
        <ChoicePanel class="pointer-events-auto" />
      </div>

      <TopActions :compact="props.compact" @toggle-view="emit('toggle-view')" />

      <div class="pointer-events-none absolute top-70 right-14 z-20 flex flex-col items-end gap-6">
        <StatusPlaque :stage="props.stageLabel" :counter="props.stageTime" />

        <p
          v-if="props.limitVisible"
          class="text-13 rounded-4 pointer-events-auto border-2 px-10 py-4 lining-nums"
          :class="
            props.limitExpired
              ? 'border-danger bg-app/80 text-danger'
              : 'border-line/70 bg-app/80 text-ink'
          "
          role="timer"
          aria-live="off"
        >
          {{ props.limitText }}
        </p>
      </div>

      <div class="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-24">
        <BattleWindow />
      </div>

      <HeroRail v-if="railsShown" />

      <HandFan v-if="!props.compact && !anyModalOpen" />

      <div
        v-if="isPlacement && !anyModalOpen"
        class="pointer-events-none absolute right-12 bottom-205 z-20 flex"
      >
        <PlacementTray class="pointer-events-auto" />
      </div>

      <HandWindow />
      <DeckWindow />
      <DiscardWindow />

      <CardDragLayer />

      <CardFlights />

      <HeroDetailsModal />

      <ProfileModal />

      <SettingsModal />

      <ConfirmModal />

      <DefeatModal
        :open="kind === WINDOWS.defeat || kind === WINDOWS.defeatFinal"
        :results="results"
        :ids="defeatIds"
        :hero="defeatHero"
        :winner="winner"
        :timeout="defeatReason === 'timeout'"
        :finished="kind === WINDOWS.defeatFinal"
        :can-watch="canWatch"
        @watch="watchGame"
        @leave="onLeaveGame"
      />

      <GameOverModal
        :open="kind === WINDOWS.final"
        :results="finalResults"
        :ids="finalIds"
        :winner="winner"
        @leave="onLeaveGame"
      />

      <GameMenu />

      <div
        v-if="showPickNumHero"
        class="bg-app/70 fixed inset-0 z-50 flex items-center justify-center p-24"
      >
        <div class="border-line bg-surface rounded-6 flex max-w-420 flex-col gap-8 border-2 p-16">
          <p class="text-16 font-medium tracking-[0.02em] uppercase">Герой для номерной клетки</p>

          <label
            v-for="hero in myHeroes"
            :key="hero.id"
            class="border-line rounded-4 flex cursor-pointer items-center gap-8 border-2 p-6"
          >
            <input
              v-model="selectedNumHeroId"
              type="radio"
              class="size-14"
              :value="String(hero.id)"
              @change="onPickNumHero(String(hero.id))"
            />
            <div class="text-15">{{ hero.name || hero.id }}</div>
          </label>
        </div>
      </div>
    </main>
  </div>
</template>

<script setup>
import PlacementTray from '~/components/molecules/game/heroes/PlacementTray.vue';
import DeckWindow from '~/components/molecules/game/cards/DeckWindow.vue';
import DiscardWindow from '~/components/molecules/game/cards/DiscardWindow.vue';
import HandWindow from '~/components/molecules/game/cards/HandWindow.vue';
import StatusPlaque from '~/components/molecules/game/controls/StatusPlaque.vue';
import GameBoard from '~/components/organisms/game/Board.vue';
import BattleWindow from '~/components/organisms/game/BattleWindow.vue';
import CardDragLayer from '~/components/organisms/game/CardDragLayer.vue';
import CardFlights from '~/components/organisms/game/CardFlights.vue';
import ChoicePanel from '~/components/organisms/game/ChoicePanel.vue';
import HintsWindow from '~/components/organisms/game/HintsWindow.vue';
import HandFan from '~/components/organisms/game/HandFan.vue';
import HeroRail from '~/components/organisms/game/HeroRail.vue';
import TopActions from '~/components/organisms/game/TopActions.vue';
import ConfirmModal from '~/components/organisms/modals/ConfirmModal.vue';
import DefeatModal from '~/components/organisms/modals/DefeatModal.vue';
import GameMenu from '~/components/organisms/modals/GameMenu.vue';
import GameOverModal from '~/components/organisms/modals/GameOverModal.vue';
import HeroDetailsModal from '~/components/organisms/modals/HeroDetailsModal.vue';
import ProfileModal from '~/components/organisms/modals/ProfileModal.vue';
import SettingsModal from '~/components/organisms/modals/SettingsModal.vue';
import { addActiveModal, isAnyModalOpen, removeActiveModal } from '~/composables/ui/useModal.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { railShown } from '~/composables/game/useGameHelpers.js';
import { WINDOWS, useGameOver } from '~/composables/game/useGameOver.js';
import BrandLogo from '~/svg/brand/logo.svg';
import { useScreenBackground } from '~/composables/ui/useScreenBackground.js';

const props = defineProps({
  hintText: { type: String, default: '' },
  hintTone: { type: String, default: '' },
  stageLabel: { type: String, default: '' },
  stageTime: { type: String, default: '' },
  limitVisible: { type: Boolean, default: false },
  limitExpired: { type: Boolean, default: false },
  limitText: { type: String, default: '' },
  compact: { type: Boolean, default: false },
  boardInteractive: { type: Boolean, default: false },
});

const emit = defineEmits(['toggle-view']);

const anyModalOpen = isAnyModalOpen();

// Фон экрана — выбор игрока (настройки): картинка с сервера, пока списка нет — подложка `bg-table`.
// Тон фона уходит в общий `screenTone`, по нему доска красит обводки поля.
const { background } = useScreenBackground();
const backgroundStyle = computed(() =>
  background.value?.url ? { backgroundImage: `url(${background.value.url})` } : {},
);

const {
  isPlacement,
  myHeroes,
  showPickNumHero,
  selectedNumHeroId,
  onPickNumHero,
  onFighterClick,
  onCellClick,
} = useGameSession();

const railsShown = computed(() =>
  railShown({ compact: props.compact, modalOpen: anyModalOpen.value }),
);

// Окна итогов: «Вы проиграли» (мои герои выбыли, партия идёт) и итог партии. Кнопки «Смотреть партию»
// и «Выйти» — единственный выход из них: оверлей и Esc окно не закрывают (`useGameOver`)
const {
  kind,
  results,
  finalResults,
  myIds,
  defeatHero,
  defeatReason,
  winner,
  canWatch,
  watchGame,
  close,
} = useGameOver();

const allIds = computed(() => (finalResults.value?.players ?? []).map(entry => entry.playerId));

// в окне поражения — только мои герои, в варианте «поражение = конец партии» — общая вкладка и все
const defeatIds = computed(() =>
  kind.value === WINDOWS.defeatFinal ? ['total', ...allIds.value] : myIds.value,
);

const finalIds = computed(() => ['total', ...allIds.value]);

const onLeaveGame = async () => {
  close();
  await navigateTo('/');
};

watch(
  showPickNumHero,
  open => (open ? addActiveModal('pickNumHero') : removeActiveModal('pickNumHero')),
  { immediate: true },
);

onBeforeUnmount(() => removeActiveModal('pickNumHero'));
</script>
