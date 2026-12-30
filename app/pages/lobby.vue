<template>
  <div class="relative flex min-h-0 flex-1 flex-col">
    <div v-if="ready" class="flex flex-1 items-center justify-center p-24">
      <Menu :season="seasonLabel" @select="onSelect" />
    </div>

    <SettingsModal />
    <GameSetupModal :content="content" />

    <Toast />
  </div>
</template>

<script setup>
import Toast from '~/components/lobby/Toast.vue';
import Menu from '~/components/lobby/Menu.vue';
import SettingsModal from '~/components/settings/SettingsModal.vue';
import GameSetupModal from '~/components/lobby/GameSetupModal.vue';
import { useSeason } from '~/composables/api/season.js';
import { useLobbyBoot } from '~/composables/lobby/useLobbyBoot';
import { exitGame } from '~/composables/lobby/useExitScreen';
import { openModal } from '~/composables/ui/useModal';
import { clearToast, notify } from '~/composables/ui/useToast';

const { ready, content, boot } = useLobbyBoot();
const { label: seasonLabel } = useSeason();

onMounted(boot);

onBeforeUnmount(clearToast);

const onSelect = item => {
  if (item.id === 'battle') {
    openModal('gameSetup');
    return;
  }
  if (item.id === 'heroes') {
    navigateTo('/heroes');
    return;
  }
  if (item.id === 'achievements') {
    navigateTo('/achievements');
    return;
  }
  if (item.id === 'settings') {
    openModal('settings');
    return;
  }
  if (item.id === 'exit') {
    exitGame();
    return;
  }
  notify(`«${item.title}» — экран в разработке`);
};
</script>
