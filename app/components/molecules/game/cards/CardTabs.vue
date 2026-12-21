<template>
  <ATabs
    v-model="activeType"
    :items="props.items"
    preset="heroCardTabs"
    indicator
    :ui="{
      tabs_root: 'flex min-h-0 flex-col gap-0',
      tabs_content: 'flex min-h-0 flex-1 flex-col pt-24',
    }"
  >
    <template v-for="item in props.items" :key="item.id" #[item.id]>
      <slot :name="item.id" />
    </template>
  </ATabs>
</template>

<script setup>
// Табы типов карт
import ATabs from '~/components/atoms/ATabs.vue';

const props = defineProps({
  items: { type: Array, default: () => [] },
});

const activeType = ref('');

watch(
  () => props.items,
  list => {
    if (list.some(item => item.id === activeType.value)) return;
    activeType.value = list[0]?.id ?? '';
  },
  { immediate: true },
);
</script>
