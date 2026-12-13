<template>
  <ScrollAreaRoot
    v-bind="restAttrs"
    :class="rootClass"
    :type="props.type"
    :scroll-hide-delay="props.scrollHideDelay"
  >
    <ScrollAreaViewport ref="viewport" :class="styles.scroll_viewport" @scroll="onScroll">
      <slot />
    </ScrollAreaViewport>

    <ScrollAreaScrollbar
      v-if="props.vertical"
      :class="[styles.scrollbar_y, !props.scrollbar && 'pointer-events-none opacity-0']"
      orientation="vertical"
    >
      <ScrollAreaThumb :class="styles.thumb_y" />
    </ScrollAreaScrollbar>

    <ScrollAreaScrollbar
      v-if="props.horizontal"
      :class="[styles.scrollbar_x, !props.scrollbar && 'pointer-events-none opacity-0']"
      orientation="horizontal"
    >
      <ScrollAreaThumb :class="styles.thumb_x" />
    </ScrollAreaScrollbar>

    <ScrollAreaCorner v-if="props.vertical && props.horizontal" :class="styles.scroll_corner" />
  </ScrollAreaRoot>
</template>

<script setup>
import {
  ScrollAreaCorner,
  ScrollAreaRoot,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from 'reka-ui';
import { useUI } from '~/composables/ui/useUI';
import { cn } from '~/ui/cn.js';

defineOptions({ inheritAttrs: false });

const emit = defineEmits(['scroll']);

const props = defineProps({
  preset: { type: String, default: 'scroll' },
  type: { type: String, default: 'hover' },
  scrollHideDelay: { type: Number, default: 600 },
  vertical: { type: Boolean, default: true },
  horizontal: { type: Boolean, default: false },
  scrollbar: { type: Boolean, default: true },
  ui: { type: Object, default: () => ({}) },
});

const attrs = useAttrs();
const { styles } = useUI(
  () => props.preset,
  () => props.ui,
);

const viewport = ref(null);
const viewportElement = computed(() => {
  const exposed = viewport.value?.viewportElement;
  return exposed?.value ?? exposed ?? null;
});

const rootClass = computed(() => cn(styles.value.scroll_root, attrs.class));
const restAttrs = computed(() => {
  const { class: className, ...rest } = attrs;
  return rest;
});

const measure = element => {
  if (!element) return;
  const top = Number(element.scrollTop) || 0;
  const height = Number(element.clientHeight) || 0;
  const total = Number(element.scrollHeight) || 0;
  emit('scroll', {
    top,
    atTop: top <= 1,
    atBottom: top + height >= total - 1,
    scrollable: total > height + 1,
  });
};

const onScroll = event => measure(event.currentTarget);

let resizeObserver = null;
let mutationObserver = null;

onMounted(async () => {
  await nextTick();
  measure(viewportElement.value);

  if (typeof ResizeObserver !== 'undefined' && viewportElement.value) {
    resizeObserver = new ResizeObserver(() => measure(viewportElement.value));
    resizeObserver.observe(viewportElement.value);
    const content = viewportElement.value.firstElementChild;
    if (content) resizeObserver.observe(content);
  }

  // контент может менять высоту без изменения размера обёртки (например, фильтры колоды):
  // пересчитываем прокрутку, чтобы фейд «есть ещё внизу» не висел на пустом экране
  if (typeof MutationObserver !== 'undefined' && viewportElement.value) {
    mutationObserver = new MutationObserver(() => measure(viewportElement.value));
    mutationObserver.observe(viewportElement.value, { childList: true, subtree: true });
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  mutationObserver?.disconnect();
});

defineExpose({ viewportElement, remeasure: () => measure(viewportElement.value) });
</script>
