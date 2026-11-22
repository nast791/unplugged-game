<template>
  <div class="size-150 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-2">
    <APicture
      v-if="props.src"
      :src="props.src"
      provider="none"
      :alt="props.name"
      :ui="{ picture_img: 'size-full object-cover' }"
      class="size-full"
    />

    <span v-else class="flex size-full items-center justify-center">
      <span class="text-32 leading-none font-semibold tracking-[0.04em] text-dim">
        {{ initials }}
      </span>
    </span>
  </div>
</template>

<script setup>
import APicture from '~/components/atoms/APicture.vue';

const props = defineProps({
  src: { type: String, default: '' },
  name: { type: String, default: '' },
});

const initials = computed(() =>
  String(props.name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => word[0]?.toUpperCase() ?? '')
    .join(''),
);
</script>
