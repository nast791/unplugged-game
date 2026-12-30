<template>
  <div
    :class="[props.wide ? 'mx-48' : 'mx-24', 'party-menu-divider h-2 shrink-0']"
    aria-hidden="true"
  />

  <div
    :class="[
      props.wide ? 'px-48 pt-32 pb-32' : 'px-24 pt-16 pb-24',
      'flex flex-wrap items-start justify-between gap-16',
    ]"
  >
    <div class="flex min-w-0 flex-1 flex-col gap-4">
      <slot name="message">
        <p v-if="props.error" class="text-16 text-brick" role="alert">{{ props.error }}</p>
        <p v-else-if="props.status" class="text-16 text-dim" role="status">{{ props.status }}</p>
      </slot>
    </div>

    <div class="flex shrink-0 items-center gap-12">
      <slot />
    </div>
  </div>
</template>

<script setup>
const props = defineProps({
  error: { type: String, default: '' },
  status: { type: String, default: '' },
  wide: { type: Boolean, default: false },
});
</script>
