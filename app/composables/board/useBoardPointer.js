import { onBeforeUnmount } from 'vue';
import { BOARD } from '~/constants/board.js';

export const useBoardPointer = ({ panBy, tiltBy, zoomBy, onHover }) => {
  let suppressClick = false;
  let suppressTimer = null;
  const drag = {
    active: false,
    mode: 'pan',
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
  };

  const onWindowPointerMove = event => {
    if (!drag.active) return;
    const dx = event.clientX - drag.lastX;
    const dy = event.clientY - drag.lastY;
    if (
      !drag.moved &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) >=
        BOARD.controls.dragThreshold
    ) {
      drag.moved = true;
    }
    if (!drag.moved) return;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    onHover();
    if (drag.mode === 'tilt') tiltBy(dy);
    else panBy(dx, dy);
  };

  const onWindowPointerUp = () => {
    if (!drag.active) return;
    drag.active = false;
    window.removeEventListener('pointermove', onWindowPointerMove);
    window.removeEventListener('pointerup', onWindowPointerUp);
    window.removeEventListener('pointercancel', onWindowPointerUp);
    if (!drag.moved) return;
    suppressClick = true;
    clearTimeout(suppressTimer);
    suppressTimer = setTimeout(() => {
      suppressClick = false;
    }, 80);
  };

  const onMouseDown = event => {
    if (event.button === 1) event.preventDefault();
  };

  const onPointerDown = event => {
    if (event.button !== 0 && event.button !== 1 && event.button !== 2) return;
    if (event.button === 1 || event.button === 2) event.preventDefault();
    drag.mode = event.button === 1 || event.button === 2 || event.shiftKey ? 'tilt' : 'pan';
    drag.active = true;
    drag.moved = false;
    drag.startX = drag.lastX = event.clientX;
    drag.startY = drag.lastY = event.clientY;
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerUp);
  };

  const onWheel = event => {
    onHover();
    zoomBy(Math.exp(event.deltaY * BOARD.controls.wheelStep));
  };

  onBeforeUnmount(() => {
    window.removeEventListener('pointermove', onWindowPointerMove);
    window.removeEventListener('pointerup', onWindowPointerUp);
    window.removeEventListener('pointercancel', onWindowPointerUp);
    clearTimeout(suppressTimer);
  });

  return {
    onWheel,
    onMouseDown,
    onPointerDown,
    isClickSuppressed: () => suppressClick,
  };
};
