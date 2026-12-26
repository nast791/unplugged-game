<template>
  <TabsRoot v-model="model" :class="rootClass" :orientation="props.orientation">
    <TabsList
      ref="list"
      :class="[styles.tabs_list, props.indicator && styles.tabs_list_indicator]"
    >
      <span
        v-if="props.indicator"
        :class="styles.tabs_indicator"
        :style="indicatorStyle"
        aria-hidden="true"
      />

      <TabsTrigger
        v-for="(item, index) in props.items"
        :key="item.id"
        :ref="value => setTrigger(index, value)"
        :class="styles.tabs_trigger"
        :value="item.id"
        :disabled="item.disabled"
      >
        {{ item.label }}
      </TabsTrigger>
    </TabsList>

    <TabsContent
      v-for="item in props.items"
      :key="item.id"
      :class="styles.tabs_content"
      :value="item.id"
    >
      <slot :name="item.id" />
    </TabsContent>
  </TabsRoot>
</template>

<script setup>
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui';
import { useUI } from '~/composables/ui/useUI';
import { cn } from '~/ui/cn.js';

defineOptions({ inheritAttrs: false });

const props = defineProps({
  items: { type: Array, default: () => [] },
  orientation: { type: String, default: 'horizontal' },
  indicator: { type: Boolean, default: false },
  preset: { type: String, default: 'tabs' },
  ui: { type: Object, default: () => ({}) },
});

const model = defineModel({ default: undefined });

const attrs = useAttrs();
const { styles } = useUI(
  () => props.preset,
  () => props.ui,
);

const rootClass = computed(() => cn(styles.value.tabs_root, attrs.class));

const list = ref(null);
const triggerElements = [];
const indicatorStyle = ref({});
let resizeObserver = null;

const setTrigger = (index, value) => {
  triggerElements[index] = value?.$el ?? value ?? null;
};

const listElement = () => list.value?.$el ?? list.value ?? null;

const activeIndex = computed(() => props.items.findIndex(item => item.id === model.value));

const updateIndicator = () => {
  if (!props.indicator) return;
  const trigger = triggerElements[activeIndex.value];
  if (!trigger) return;
  indicatorStyle.value = {
    left: `${trigger.offsetLeft}px`,
    width: `${trigger.offsetWidth}px`,
  };
};

watch([() => model.value, () => props.items, () => props.indicator], async () => {
  await nextTick();
  updateIndicator();
});

onMounted(async () => {
  await nextTick();
  updateIndicator();

  if (props.indicator && typeof ResizeObserver !== 'undefined' && listElement()) {
    resizeObserver = new ResizeObserver(updateIndicator);
    resizeObserver.observe(listElement());
  }
  if (props.indicator) window.addEventListener('resize', updateIndicator);
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  if (props.indicator) window.removeEventListener('resize', updateIndicator);
});
</script>
