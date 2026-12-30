<template>
  <div
    class="flex min-w-0 flex-col items-start gap-20 md:flex-row md:items-center md:gap-40"
  >
    <div class="party-menu-frame before:hidden relative size-200 shrink-0 rounded-8 p-2">
      <div class="profile-avatar-backdrop size-full overflow-hidden rounded-6">
        <APicture
          v-if="props.avatarImage"
          :src="props.avatarImage"
          provider="none"
          :alt="props.nick"
          class="size-full"
          :ui="{
            picture_root: 'size-full rounded-0 bg-transparent',
            picture_img: 'size-full object-cover',
          }"
        />

        <AAvatar
          v-else
          :icon="props.avatarIcon"
          :alt="props.nick"
          class="size-full border-0"
          :ui="{
            avatar_root: 'size-full border-0 bg-transparent',
            avatar_icon: 'text-gold-light size-128',
          }"
        />
      </div>
    </div>

    <div class="flex min-w-0 flex-col items-start gap-14">
      <h3 class="text-36 leading-none font-medium break-words text-white">
        {{ props.nick }}
      </h3>

      <span
        v-if="props.title"
        class="text-gold-light border-gold-soft/60 from-[#d58c51] via-[#372315] to-[#1c110b] inline-flex rounded-4 border bg-gradient-to-b px-18 py-8 text-16 leading-none shadow-[inset_0_calc(var(--spacing)*1)_0_rgba(255,223,176,0.18)]"
      >
        {{ props.title }}
      </span>
    </div>

    <slot name="aside" />
  </div>
</template>

<script setup>
// Строка профиля: аватар, имя и выбранный титул
import AAvatar from '~/components/atoms/AAvatar.vue';
import APicture from '~/components/atoms/APicture.vue';

const props = defineProps({
  avatarImage: { type: String, default: '' },
  avatarIcon: { type: String, default: '' },
  nick: { type: String, default: '' },
  title: { type: String, default: '' },
});
</script>
