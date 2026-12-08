import { ANIMATION_DURATIONS } from '#shared/constants/tuning.js';

export { ANIMATION_DURATIONS };

export const ANIMATION_SPEEDS = [
  { id: 'slow', title: 'Медленно', scale: 1.6 },
  { id: 'medium', title: 'Средне', scale: 1 },
  { id: 'fast', title: 'Быстро', scale: 0.6 },
];

export const DEFAULT_ANIMATION_SPEED = 'medium';

export const ANIMATION_SPEED_OPTIONS = ANIMATION_SPEEDS.map(entry => ({
  value: entry.id,
  label: entry.title,
}));

export const animationSpeed = id =>
  ANIMATION_SPEEDS.find(entry => entry.id === String(id)) ??
  ANIMATION_SPEEDS.find(entry => entry.id === DEFAULT_ANIMATION_SPEED);

export const animationScale = id => animationSpeed(id).scale;

export const scaledDuration = (name, speed = DEFAULT_ANIMATION_SPEED) =>
  Math.round((Number(ANIMATION_DURATIONS[name]) || 0) * animationScale(speed));

export default ANIMATION_DURATIONS;
