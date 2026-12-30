<template>
  <div
    class="relative mx-auto flex h-dvh max-w-2560 flex-col overflow-hidden"
    :class="chrome.frame ? 'lobby-root bg-app text-ink' : ''"
    data-layout="default"
  >
    <div
      v-if="chrome.frame"
      class="lobby-backdrop pointer-events-none absolute inset-0"
      aria-hidden="true"
    />

    <Header v-if="chrome.header" :loading="loading" />

    <main class="relative z-10 flex min-h-0 flex-1 flex-col overflow-x-hidden">
      <slot />
    </main>

    <Footer v-if="chrome.footer" />

    <ProfileModal v-if="chrome.header" />

    <NicknameModal />

    <ExitScreen />

    <ALoader v-if="loading" class="fixed inset-0 z-30" />
  </div>
</template>

<script setup>
import ALoader from '~/components/atoms/ALoader.vue';
import Footer from '~/components/layout/Footer.vue';
import Header from '~/components/layout/Header.vue';
import ExitScreen from '~/components/lobby/ExitScreen.vue';
import NicknameModal from '~/components/profile/NicknameModal.vue';
import ProfileModal from '~/components/profile/ProfileModal.vue';
import { useLobbyReady } from '~/composables/lobby/useLobbyBoot.js';
import { useExitScreen } from '~/composables/lobby/useExitScreen.js';
import { useProfile } from '~/composables/profile/useProfile.js';
import { closeModal, isModalOpen, openModal } from '~/composables/ui/useModal.js';
import { usePagesPending } from '~/composables/ui/usePagePending.js';

const CHROME = {
  lobby: { frame: true, header: true, footer: true, loader: true },
  heroes: { frame: true, header: true, footer: false, loader: true },
  achievements: { frame: true, header: true, footer: false, loader: false },
  game: { frame: false, header: false, footer: false, loader: false },
};

const DEFAULT_CHROME = { frame: true, header: true, footer: false, loader: true };

const route = useRoute();
const ready = useLobbyReady();
const pagesPending = usePagesPending();

const chrome = computed(() => CHROME[String(route.name ?? '')] ?? DEFAULT_CHROME);
const loading = computed(() => chrome.value.loader && (!ready.value || pagesPending.value));

const { profile, hasNickname, loaded, load: loadProfile } = useProfile();
const { exited } = useExitScreen();
const nicknameRequired = computed(
  () => loaded.value && Boolean(profile.value) && !hasNickname.value,
);

watch(
  [nicknameRequired, exited],
  ([required, isExited]) => {
    if (required && !isExited) openModal('nickname');
    else if (isModalOpen('nickname')) closeModal('nickname');
  },
  { immediate: true },
);

onMounted(loadProfile);
</script>
