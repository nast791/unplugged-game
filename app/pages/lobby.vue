<template>
  <div class="relative flex min-h-0 flex-1 flex-col">
    <div v-if="ready" class="flex flex-1 items-center justify-center p-24">
      <Menu :season="seasonLabel" @select="onSelect" />
    </div>

    <ProfileModal />
    <SettingsModal />
    <TableSetupModal :content="content" />

    <ExitScreen />

    <Toast />
  </div>
</template>

<script setup>
import Toast from '~/components/molecules/lobby/Toast.vue';
import ExitScreen from '~/components/organisms/lobby/ExitScreen.vue';
import Menu from '~/components/organisms/lobby/Menu.vue';
import ProfileModal from '~/components/organisms/modals/ProfileModal.vue';
import SettingsModal from '~/components/organisms/modals/SettingsModal.vue';
import TableSetupModal from '~/components/organisms/modals/TableSetupModal.vue';
import { useSeason } from '~/composables/api/season.js';
import { useLobbyBoot } from '~/composables/ui/useLobbyBoot';
import { useSeoTitle } from '~/composables/ui/useSeoTitle';
import { exitGame } from '~/composables/ui/useExitScreen';
import { openModal } from '~/composables/ui/useModal';
import { clearToast, notify } from '~/composables/ui/useToast';

useSeoTitle('Лобби');

const { ready, content, boot } = useLobbyBoot();
const { label: seasonLabel } = useSeason();

onMounted(boot);

onBeforeUnmount(clearToast);

const onSelect = item => {
  if (item.id === 'table') {
    openModal('table');
    return;
  }
  if (item.id === 'heroes') {
    navigateTo('/heroes');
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
