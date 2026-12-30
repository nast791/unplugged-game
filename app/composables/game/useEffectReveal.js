import { ref, watch } from 'vue';
import { cardKey } from '#shared/helpers/cards.js';

const SOURCE_TTL = 10000;
const sources = new Map();

// Пока карта эффекта на экране, игра ждёт: окна скрыты, ход не передаётся.
const effectReveal = ref(false);
// Компонент показа карты смонтирован: только тогда игре есть кому доиграть карту после анимации.
const revealUi = ref(false);

export const effectRevealShown = () => effectReveal;

export const effectRevealMounted = () => revealUi;

export const setEffectRevealMounted = value => {
  revealUi.value = value === true;
};

export const setEffectRevealShown = value => {
  effectReveal.value = value === true;
};

export const waitForEffectReveal = () => {
  if (!effectReveal.value) return Promise.resolve();
  return new Promise(resolve => {
    const stop = watch(effectReveal, shown => {
      if (shown) return;
      stop();
      resolve();
    });
  });
};

/** Запомнить прямоугольник карты в руке: с него начнётся полёт в центр экрана. */
export const rememberEffectRevealSource = (card, rect) => {
  if (!card || !rect) return;
  const key = cardKey(card);
  if (!key) return;
  const now = Date.now();
  for (const [storedKey, entry] of sources) {
    if (now - entry.at > SOURCE_TTL) sources.delete(storedKey);
  }
  sources.set(key, {
    rect: {
      left: Number(rect.left) || 0,
      top: Number(rect.top) || 0,
      width: Number(rect.width) || 0,
      height: Number(rect.height) || 0,
    },
    at: now,
  });
};

/** Забрать сохранённый прямоугольник один раз; остальным зрителям карта просто появляется в центре. */
export const takeEffectRevealSource = card => {
  if (!card) return null;
  const key = cardKey(card);
  const entry = sources.get(key);
  if (!entry) return null;
  sources.delete(key);
  return Date.now() - entry.at <= SOURCE_TTL ? entry.rect : null;
};
