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

    <Header v-if="chrome.header" />

    <main class="relative z-10 flex min-h-0 flex-1 flex-col overflow-x-hidden">
      <slot />
    </main>

    <Footer v-if="chrome.footer" />

    <ProfileModal v-if="chrome.header" />

    <ALoader v-if="loading" class="fixed inset-0 z-30" />
  </div>
</template>

<script setup>
import ALoader from '~/components/atoms/ALoader.vue';
import Footer from '~/components/organisms/layout/Footer.vue';
import Header from '~/components/organisms/layout/Header.vue';
import ProfileModal from '~/components/organisms/modals/ProfileModal.vue';
import { useLobbyReady } from '~/composables/ui/useLobbyBoot.js';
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
</script>
