import { ref } from 'vue';

// Показ битвы вместо старого окна: карты в центре, свойства и урон — в окне подсказок.
const active = ref(false);
const hints = ref(false);
const finishReady = ref(false);
const mounted = ref(false);

export const battleRevealActive = () => active;
export const battleRevealHints = () => hints;
export const battleFinishReady = () => finishReady;
export const battleRevealMounted = () => mounted;

export const setBattleRevealMounted = value => {
  mounted.value = value === true;
};

export const setBattleRevealActive = value => {
  active.value = value === true;
};
export const setBattleRevealHints = value => {
  hints.value = value === true;
};
export const setBattleFinishReady = value => {
  finishReady.value = value === true;
};
