<template>
  <Teleport v-if="exited" to="body">
    <section
      class="bg-app/95 backdrop-blur-8 fixed inset-0 z-[100] flex flex-col items-center justify-center gap-20"
    >
      <Icon name="lucide:door-open" class="text-dim size-64" aria-hidden="true" />
      <h2 class="text-32 font-semibold">Вы вышли из игры</h2>
      <p class="text-16 text-dim max-w-520 text-center">
        Вкладку можно закрыть. Профиль и настройки сохранены в этом браузере.
      </p>
      <AButton variant="bronze" class="mt-8 min-w-180" @click="returnToLobby()">
        Вернуться
      </AButton>
    </section>
  </Teleport>
</template>

<script setup>
// Оверлей «Вы вышли из игры»
import AButton from '~/components/atoms/AButton.vue';
import { useExitScreen } from '~/composables/lobby/useExitScreen';

const { exited, returnToLobby } = useExitScreen();
</script>
