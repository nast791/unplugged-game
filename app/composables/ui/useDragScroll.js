import { onUnmounted, ref } from 'vue';
import { resolveValue } from '~/composables/ui/useReactiveOptions.js';

const elementOf = value => {
  const raw = resolveValue(value);
  const element = raw?.value ?? raw;
  return element?.$el ?? element ?? null;
};

export const useDragScroll = (target, options = {}) => {
  const dragging = ref(false);
  const threshold = () => Math.max(0, Number(resolveValue(options.threshold)) || 0);

  let active = null;
  let suppressClick = false;
  let clickTimer = null;

  const stop = () => {
    if (typeof document === 'undefined') return;
    document.removeEventListener('pointermove', onPointermove);
    document.removeEventListener('pointerup', onPointerup);
    document.removeEventListener('pointercancel', onPointerup);
    active = null;
    dragging.value = false;
  };

  const onPointermove = event => {
    if (!active || event.pointerId !== active.pointerId) return;

    const delta = event.clientY - active.startY;
    if (!active.started) {
      if (Math.abs(delta) < threshold()) return;
      active.started = true;
      dragging.value = true;
    }

    const element = elementOf(target);
    if (!element) return;
    element.scrollTop = active.scrollTop - delta;
  };

  const onPointerup = event => {
    if (!active || event.pointerId !== active.pointerId) return;

    const started = active.started;
    stop();
    if (!started) return;

    suppressClick = true;
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => {
      suppressClick = false;
    }, 0);
  };

  const onPointerdown = event => {
    if (event.button !== 0 || event.pointerType === 'touch') return;

    const element = elementOf(target);
    if (!element) return;

    active = {
      pointerId: event.pointerId,
      startY: event.clientY,
      scrollTop: Number(element.scrollTop) || 0,
      started: false,
    };
    document.addEventListener('pointermove', onPointermove);
    document.addEventListener('pointerup', onPointerup);
    document.addEventListener('pointercancel', onPointerup);
  };

  const onClickCapture = event => {
    if (!suppressClick) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  };

  onUnmounted(() => {
    stop();
    clearTimeout(clickTimer);
  });

  return {
    dragging,
    handlers: {
      onPointerdown,
      onClickCapture,
    },
  };
};

export default useDragScroll;
