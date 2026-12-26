import * as Vue from 'vue';

const autoImports = {
  computed: Vue.computed,
  ref: Vue.ref,
  reactive: Vue.reactive,
  readonly: Vue.readonly,
  watch: Vue.watch,
  watchEffect: Vue.watchEffect,
  nextTick: Vue.nextTick,
  onMounted: Vue.onMounted,
  onBeforeUnmount: Vue.onBeforeUnmount,
  onUnmounted: Vue.onUnmounted,
  useId: Vue.useId,
  useSlots: Vue.useSlots,
  useAttrs: Vue.useAttrs,
  toValue: Vue.toValue,
};

for (const [name, value] of Object.entries(autoImports)) {
  if (globalThis[name] === undefined) globalThis[name] = value;
}

if (globalThis.ResizeObserver === undefined) {
  globalThis.ResizeObserver = class {
    observe() {}

    unobserve() {}

    disconnect() {}
  };
}
