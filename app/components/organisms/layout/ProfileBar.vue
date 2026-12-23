<template>
  <section class="relative flex items-center gap-16">
    <span class="text-ink flex items-center gap-6">
      <APicture
        :src="CURRENCY_ART"
        provider="none"
        preset="heroArt"
        alt=""
        aria-hidden="true"
        class="size-24 shrink-0"
      />
      <span class="text-16 lining-nums">{{ currencyLabel }}</span>
    </span>

    <AButton
      variant="ghost"
      icon
      class="rounded-full p-0"
      :aria-label="`Профиль игрока ${nick}`"
      @click="openProfile"
    >
      <span class="from-info via-violet to-pink inline-flex rounded-full bg-gradient-to-br p-1">
        <AAvatar
          :icon="avatar || DEFAULT_AVATAR"
          :alt="nick"
          class="bg-surface-2 size-44 border-0"
        />
      </span>
    </AButton>
  </section>
</template>

<script setup>
import AAvatar from '~/components/atoms/AAvatar.vue';
import AButton from '~/components/atoms/AButton.vue';
import APicture from '~/components/atoms/APicture.vue';
import { CURRENCY_ART } from '~/constants/currency.js';
import { useProfile } from '~/composables/ui/useProfile';
import { openModal } from '~/composables/ui/useModal';

const { nick, avatar, currency } = useProfile();

const DEFAULT_AVATAR = 'lucide:user-round';

const currencyLabel = computed(() =>
  String(Math.max(0, Math.trunc(currency.value))).replace(/\B(?=(\d{3})+(?!\d))/g, ' '),
);

const openProfile = () => openModal('profile');
</script>
