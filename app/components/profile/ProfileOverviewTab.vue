<template>
  <div class="flex min-w-0 flex-col gap-24">
    <ProfileIdentity
      :avatar-image="avatarImage"
      :avatar-icon="avatarIcon"
      :nick="nick"
      :title="titleLabel"
    />

    <div
      class="flex items-start gap-12"
    >
      <div class="party-menu-frame relative w-full rounded-10 p-2">
        <div
          class="from-info/40 via-[#1b3d52] to-app relative aspect-square flex-1 overflow-hidden rounded-8 bg-gradient-to-br"
        >
          <APicture
            v-if="favoriteHeroImage"
            :src="favoriteHeroImage"
            provider="none"
            :alt="favoriteHeroLabel"
            loading="eager"
            class="absolute inset-0 size-full"
            :ui="{
              picture_root: 'size-full rounded-0 bg-transparent',
              picture_img: 'size-full object-cover',
            }"
          />

          <div
            class="absolute inset-x-0 bottom-0 flex flex-col items-center bg-gradient-to-t from-black/95 via-black/55 to-transparent px-16 pt-52 pb-16 text-center"
          >
            <p class="text-24 leading-none font-semibold text-white">
              {{ favoriteHeroLabel }}
            </p>
            <p class="text-ink/80 mt-6 text-16 leading-none">
              {{ favoriteMatchesLabel }} · {{ favoriteWinRate }}% побед
            </p>
          </div>
        </div>
      </div>

      <div class="grid min-w-385 grid-cols-2 content-start gap-8">
        <div
          v-for="tile in statTiles"
          :key="tile.id"
          class="border-[#4b5256] border-2 from-[#242c31] via-[#1b2227] to-[#11161a] flex min-h-141 flex-col items-center justify-between gap-8 rounded-6 border bg-gradient-to-b p-16 text-center shadow-[inset_0_calc(var(--spacing)*1)_0_rgba(255,255,255,0.04)]"
        >
          <APicture
            v-if="tile.image"
            :src="tile.image"
            provider="none"
            alt=""
            aria-hidden="true"
            class="size-60 shrink-0"
            :ui="{
              picture_root: 'size-60 shrink-0 rounded-0 bg-transparent',
              picture_img: 'size-full object-contain',
            }"
          />

          <div class="flex flex-col gap-4">
            <span class="text-16 leading-tight text-ink">{{ tile.label }}</span>
            <span class="text-18 leading-none font-medium text-white">{{ tile.value }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
// Вкладка «Обзор» окна профиля
import { DEFAULT_CAMPAIGN_LABEL } from '#shared/constants/ui.js';
import { plural } from '#shared/helpers/plural.js';
import APicture from '~/components/atoms/APicture.vue';
import ProfileIdentity from '~/components/profile/ProfileIdentity.vue';
import {
  profileAvatarIcon,
  profileAvatarImage,
  profileNick,
  profileTitleLabel,
  useProfile,
} from '~/composables/profile/useProfile.js';

const props = defineProps({
  profile: { type: Object, default: null },
});

const { profile: ownProfile } = useProfile();

const activeProfile = computed(() => props.profile ?? ownProfile.value);

const nick = computed(() => profileNick(activeProfile.value));
const avatarImage = computed(() => profileAvatarImage(activeProfile.value));
const avatarIcon = computed(() => profileAvatarIcon(activeProfile.value));

const stats = computed(() => activeProfile.value?.stats ?? {});
const wins = computed(() => Math.max(0, Number(stats.value.wins) || 0));
const titleLabel = computed(() => profileTitleLabel(activeProfile.value));
const favoriteHero = computed(() => activeProfile.value?.favoriteHero ?? null);
const favoriteHeroLabel = computed(() => favoriteHero.value?.name || 'Дороти');
const favoriteHeroImage = computed(() => favoriteHero.value?.image || '');
const favoriteMatches = computed(
  () => Math.max(0, Number(favoriteHero.value?.matches) || 0),
);
const favoriteWins = computed(() => Math.max(0, Number(favoriteHero.value?.wins) || 0));
const favoriteWinRate = computed(() =>
  favoriteMatches.value > 0
    ? Math.min(100, Math.round((favoriteWins.value / favoriteMatches.value) * 100))
    : 0,
);
const favoriteMatchesLabel = computed(
  () =>
    `${favoriteMatches.value} ${plural(favoriteMatches.value, 'партия', 'партии', 'партий')}`,
);
const campaignLabel = computed(
  () => String(activeProfile.value?.campaign?.label ?? '').trim() || DEFAULT_CAMPAIGN_LABEL,
);

const statTiles = computed(() => [
  {
    id: 'heroes',
    image: '/images/ui/heroes-opened.webp',
    label: 'Открыто героев:',
    value: `${Math.max(0, Number(activeProfile.value?.heroes?.opened) || 0)} / ${Math.max(0, Number(activeProfile.value?.heroes?.total) || 0)}`,
  },
  {
    id: 'achievements',
    image: '/images/ui/achievements.webp',
    label: 'Достижения:',
    value: `${Math.max(0, Number(activeProfile.value?.achievements?.completed) || 0)} / ${Math.max(0, Number(activeProfile.value?.achievements?.total) || 0)}`,
  },
  {
    id: 'campaign',
    image: '/images/ui/campaign.webp',
    label: 'Кампания:',
    value: campaignLabel.value,
  },
  {
    id: 'wins',
    image: '/images/ui/wins.webp',
    label: 'Всего побед:',
    value: String(wins.value),
  },
]);
</script>
