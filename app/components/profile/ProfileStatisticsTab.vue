<template>
  <div class="flex min-w-0 flex-col gap-24">
    <ProfileIdentity
      :avatar-image="avatarImage"
      :avatar-icon="avatarIcon"
      :nick="nick"
      :title="titleLabel"
    >
      <template #aside>
        <span class="inline-flex self-end md:ml-auto">
          <AHelp
            :text="TOOLTIPS.profile.heroStats()"
            label="Подсказка: статистика героев"
          />
        </span>
      </template>
    </ProfileIdentity>

    <section v-if="heroRows.length" class="flex min-w-0 flex-col gap-10">
      <div
        v-for="row in heroRows"
        :key="row.id"
        class="border-[#3d454c] from-[#242c31] via-[#1a2026] to-[#101418] flex min-w-0 items-center gap-16 rounded-6 border bg-gradient-to-r pr-12 py-2 pl-2 shadow-[inset_0_calc(var(--spacing)*1)_0_rgba(255,255,255,0.04)]"
      >
        <span class="party-menu-frame before:hidden relative block size-60 shrink-0 rounded-4 border-1">
          <span class="profile-avatar-backdrop block size-full overflow-hidden rounded-4">
            <APicture
              v-if="row.image"
              :src="row.image"
              provider="none"
              alt=""
              class="size-full"
              :ui="{
                picture_root: 'size-full rounded-0 bg-transparent',
                picture_img: 'size-full object-cover',
              }"
            />

            <AAvatar
              v-else
              :alt="row.name"
              class="size-full border-0"
              :ui="{
                avatar_root: 'size-full rounded-0 border-0 bg-transparent',
                avatar_initials: 'text-14 text-ink',
              }"
            />
          </span>
        </span>

        <span class="text-18 leading-tight min-w-0 flex-1 truncate text-white">
          {{ row.name }}
        </span>

        <span class="text-16 text-ink shrink-0 whitespace-nowrap">{{ row.scoreLabel }}</span>

        <span class="flex shrink-0 items-center gap-10">
          <span
            class="block h-8 w-140 overflow-hidden rounded-full bg-[#2a3036] shadow-[inset_0_0_calc(var(--spacing)*2)_rgba(0,0,0,0.55)]"
          >
            <span
              class="progress-fill from-[#b08043] via-gold-soft to-gold-light block h-full rounded-full bg-gradient-to-r shadow-[0_0_calc(var(--spacing)*8)_rgba(242,194,78,0.25)]"
              :style="{ width: `${row.winRate}%` }"
            />
          </span>

          <span class="text-16 text-ink w-40 text-right whitespace-nowrap">
            {{ row.winRate }}%
          </span>
        </span>
      </div>
    </section>

    <p v-else class="text-dim text-16">Пока нет сыгранных партий</p>
  </div>
</template>

<script setup>
// Вкладка «Статистика» окна профиля
import AAvatar from '~/components/atoms/AAvatar.vue';
import AHelp from '~/components/atoms/AHelp.vue';
import APicture from '~/components/atoms/APicture.vue';
import ProfileIdentity from '~/components/profile/ProfileIdentity.vue';
import { profileTitleLabel, useProfile } from '~/composables/profile/useProfile.js';
import { TOOLTIPS } from '~/constants/tooltips.js';

const { profile, nick, avatarImage, avatarIcon } = useProfile();

const titleLabel = computed(() => profileTitleLabel(profile.value));

const heroRows = computed(() => {
  const rows = Array.isArray(profile.value?.heroStats) ? profile.value.heroStats : [];
  return rows
    .filter(row => row.matches > 0)
    .map(row => {
      const matches = Math.max(0, Number(row.matches) || 0);
      const wins = Math.max(0, Number(row.wins) || 0);
      return {
        ...row,
        scoreLabel: `${wins} / ${matches}`,
        winRate: matches > 0 ? Math.min(100, Math.round((wins / matches) * 100)) : 0,
      };
    });
});
</script>
