<template>
  <div class="flex min-w-0 flex-col gap-24">
    <ProfileIdentity
      :avatar-image="previewAvatarImage"
      :avatar-icon="previewAvatarIcon"
      :nick="nick"
      :title="selectedTitleLabel"
    />

    <section class="flex min-w-0 flex-col gap-12">
      <h3 class="text-20 text-ink font-medium">Титул</h3>

      <ASelect
        v-model="selectedTitleId"
        :options="titleOptions"
        aria-label="Титул"
        :ui="{ select_trigger: 'self-center border-0 bg-transparent p-0' }"
      >
        <template #trigger>
          <span
            class="party-menu-frame party-menu-frame-hover group relative flex w-full items-center justify-between gap-10 rounded-6 px-18 py-12 text-18 shadow-[inset_0_calc(var(--spacing)*1)_0_rgba(255,246,226,0.07)] before:hidden"
          >
            <span
              class="text-gold-light group-hover:text-[#b4bcc5] min-w-0 truncate transition-colors"
            >
              {{ selectedTitleLabel }}
            </span>
            <Icon
              name="lucide:chevron-down"
              class="text-gold-light group-hover:text-dim size-16 shrink-0 transition-colors"
              aria-hidden="true"
            />
          </span>
        </template>
      </ASelect>
    </section>

    <section class="flex min-w-0 flex-col gap-16">
      <h3 class="text-20 text-ink font-medium">Выберите аватар</h3>

      <div class="grid grid-cols-5 items-start gap-x-16 gap-y-24">
        <button
          v-for="option in avatarOptions"
          :key="option.id"
          type="button"
          class="flex min-w-0 flex-col items-center gap-10 text-center"
          :aria-pressed="selectedAvatarId === option.id"
          @click="selectedAvatarId = option.id"
        >
          <span
            class="profile-avatar-backdrop relative block aspect-square w-full overflow-hidden rounded-6 border-2 transition-[border-color,box-shadow]"
            :class="
              selectedAvatarId === option.id
                ? 'border-gold-light shadow-[0_0_18px_rgba(242,210,154,0.55)]'
                : 'border-gold-soft/40 hover:border-gold-soft/70'
            "
          >
            <APicture
              :src="option.image"
              provider="none"
              alt=""
              class="size-full"
              :ui="{
                picture_root: 'size-full rounded-0 bg-transparent',
                picture_img: 'size-full object-cover',
              }"
            />
          </span>

          <span class="text-14 text-ink leading-tight break-words">{{ option.label }}</span>
        </button>
      </div>
    </section>
  </div>
</template>

<script setup>
// Вкладка «Аватар и титул» окна профиля
import {
  DEFAULT_PROFILE_AVATAR,
  DEFAULT_PROFILE_TITLE,
  PROFILE_AVATAR_ICONS,
} from '#shared/constants/ui.js';
import { HERO_COSMETIC_DEFAULT } from '#shared/constants/cosmetics.js';
import APicture from '~/components/atoms/APicture.vue';
import ASelect from '~/components/atoms/ASelect.vue';
import ProfileIdentity from '~/components/profile/ProfileIdentity.vue';
import { useHeroPacks } from '~/composables/api/heroes.js';
import { useProfile } from '~/composables/profile/useProfile.js';

const { profile, nick, avatarImage, avatarIcon, saveProfile } = useProfile();
const { packs, load } = useHeroPacks();

const selectedAvatarId = ref(String(profile.value?.avatar || DEFAULT_PROFILE_AVATAR));
const selectedTitleId = ref(
  String(profile.value?.titleId || profile.value?.titles?.[0]?.id || 'novice'),
);

const titleOptions = computed(() => {
  const titles = Array.isArray(profile.value?.titles) ? profile.value.titles : [];
  const list = titles.length ? titles : [{ id: 'novice', title: DEFAULT_PROFILE_TITLE }];
  return list.map(title => ({
    value: String(title.id),
    label: String(title.title || DEFAULT_PROFILE_TITLE),
  }));
});

const selectedTitleLabel = computed(
  () =>
    titleOptions.value.find(option => option.value === selectedTitleId.value)?.label ||
    DEFAULT_PROFILE_TITLE,
);

const avatarOptions = computed(() => {
  const data = packs.data.value ?? {};
  const openedIds = Array.isArray(profile.value?.heroes?.openedIds)
    ? profile.value.heroes.openedIds
    : [];
  const heroOptions = openedIds.flatMap(id => {
    const pack = data[String(id)];
    if (!pack) return [];
    const options = Array.isArray(pack.cosmetics?.avatars) ? pack.cosmetics.avatars : [];
    const list = options.length
      ? options
      : [{ id: HERO_COSMETIC_DEFAULT, image: pack.hexPortrait || pack.portrait || '' }];
    const heroAvatars = list
      .map(option => {
        const image = String(option.image || '');
        if (!image) return null;
        return { id: image, image, label: String(pack.name || pack.id || '') };
      })
      .filter(option => option && option.label);
    const assistantAvatars = (pack.fighters ?? [])
      .filter(fighter => fighter.type === 'assistant')
      .map(fighter => {
        const image = String(fighter.image || fighter.hexPortrait || '');
        if (!image) return null;
        return {
          id: image,
          image,
          label: String(fighter.name || fighter.id || pack.name || ''),
        };
      })
      .filter(option => option && option.label);
    return [...heroAvatars, ...assistantAvatars];
  });

  return [
    { id: DEFAULT_PROFILE_AVATAR, image: DEFAULT_PROFILE_AVATAR, label: 'Незнакомец' },
    ...heroOptions,
  ];
});

const selectedAvatar = computed(
  () => avatarOptions.value.find(option => option.id === selectedAvatarId.value) ?? null,
);
const previewAvatarImage = computed(() => selectedAvatar.value?.image || avatarImage.value);
const previewAvatarIcon = computed(() =>
  selectedAvatar.value?.image ? PROFILE_AVATAR_ICONS[0] : avatarIcon.value,
);

const save = () =>
  saveProfile({
    avatar: selectedAvatarId.value,
    titleId: selectedTitleId.value,
  });

defineExpose({ save });

onMounted(() => {
  void load();
});
</script>
