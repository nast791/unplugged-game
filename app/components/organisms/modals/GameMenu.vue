<template>
  <section
    v-if="open"
    class="bg-app/78 backdrop-blur-16 fixed inset-0 z-50 flex items-center justify-center p-24"
    aria-label="Меню партии"
    @click.self="closeGameMenu()"
    @contextmenu.prevent
  >
    <div
      class="party-menu-frame rounded-10 relative flex max-h-[90dvh] w-480 max-w-full flex-col overflow-hidden"
    >
      <header class="flex items-center justify-between gap-18 px-24 pt-34 pb-9">
        <h2 class="text-16 leading-none font-light tracking-[0.1em] text-[#e6e2d7] uppercase">
          Меню партии
        </h2>

        <AButton
          variant="ghost"
          icon
          class="-mr-5 size-34 p-0 text-[#c4c0b7] hover:text-white"
          aria-label="Вернуться в партию"
          @click="closeGameMenu()"
        >
          <Icon name="lucide:x" class="size-24! [stroke-width:1.5]" aria-hidden="true" />
        </AButton>
      </header>

      <div class="party-menu-divider mx-24 h-2 shrink-0" aria-hidden="true" />

      <AScroll class="min-h-0 flex-1" :ui="scrollUi">
        <div class="flex flex-col gap-12 px-24 pt-22 pb-19">
          <AButton variant="party" class="party-menu-item" @click="openProfile">Профиль</AButton>

          <AButton variant="party" class="party-menu-item" @click="openSettings">Настройки</AButton>

          <AButton variant="party" class="party-menu-item" @click="workInProgress('Справка')">
            Справка
          </AButton>

          <AButton
            variant="party"
            class="party-menu-item party-menu-item--danger"
            :disabled="isGameOver"
            @click="resign"
          >
            Сдаться
          </AButton>

          <AButton variant="party" class="party-menu-item" @click="leaveToLobby">
            Выйти в лобби
          </AButton>
        </div>
      </AScroll>
    </div>
  </section>
</template>

<script setup>
// Меню игры
import AButton from '~/components/atoms/AButton.vue';
import AScroll from '~/components/atoms/AScroll.vue';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { askConfirm } from '~/composables/ui/useConfirm.js';
import { closeGameMenu, openGameMenu, useGameMenu } from '~/composables/ui/useGameMenu.js';
import { getActiveModals, openModal } from '~/composables/ui/useModal.js';
import { notify } from '~/composables/ui/useToast';

const { open } = useGameMenu();
const { isGameOver, onResign } = useGameSession();

const scrollUi = {
  scrollbar_y: 'm-2 flex w-1 cursor-grab justify-center rounded-8 bg-transparent',
  thumb_y:
    'relative w-full! cursor-grab rounded-8 bg-gold-soft/50 hover:bg-gold-soft/80 active:cursor-grabbing',
};

const escapeTaken = () =>
  getActiveModals().value.length > 0 || Boolean(document.querySelector('[data-esc-layer]'));

const onKeydown = event => {
  if (event.key !== 'Escape') return;
  if (open.value) {
    closeGameMenu();
    return;
  }
  if (escapeTaken()) return;
  openGameMenu();
};

onMounted(() => document.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown));

const resign = async () => {
  closeGameMenu();
  const confirmed = await askConfirm({
    title: 'Сдаться?',
    text: 'Партия для вас завершится.',
    confirmLabel: 'Сдаться',
  });
  if (!confirmed) return;
  await onResign();
};

const leaveToLobby = async () => {
  closeGameMenu();
  const confirmed = await askConfirm({
    title: 'Выйти в лобби?',
    text: 'Партия останется только по своему адресу в этой вкладке.',
    confirmLabel: 'Выйти',
  });
  if (!confirmed) return;
  await navigateTo('/');
};

const workInProgress = title => {
  closeGameMenu();
  notify(`«${title}» — экран в разработке`);
};

const openProfile = () => {
  closeGameMenu();
  openModal('profile');
};

const openSettings = () => {
  closeGameMenu();
  openModal('settings');
};
</script>
