<template>
  <ATabs v-model="activeType" :items="props.items">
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
