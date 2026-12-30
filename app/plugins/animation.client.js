import { watchEffect } from 'vue';
import { useSettings } from '~/composables/settings/useSettings.js';

export default defineNuxtPlugin(() => {
  const { load, applyAnimationScale, scale } = useSettings();

  load();
  watchEffect(() => applyAnimationScale(scale.value));
});
