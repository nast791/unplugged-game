export const HEALTH_TONES = {
  ok: { color: 'var(--color-success)' },
  mid: { color: 'var(--color-gold)' },
  low: { color: 'var(--color-brick)' },
  down: { color: 'var(--color-line)' },
};

export const HEALTH_THRESHOLDS = { low: 25, mid: 60 };

/** Сердце гекса героя: у него свои пороги (30%) и тона, общие HP-цвета не трогаем. */
export const HEART_TONES = {
  ok: 'none',
  mid: 'grayscale(1) sepia(1) saturate(3) hue-rotate(18deg) brightness(1.2)',
  low: 'grayscale(1) sepia(1) saturate(0.5) hue-rotate(35deg) brightness(0.9)',
};

export const HEART_THRESHOLDS = { low: 30, mid: 60 };

export const heartToneKey = percent => {
  if (percent == null || percent === '') return 'ok';
  const value = Number(percent);
  if (!Number.isFinite(value)) return 'ok';
  if (value < HEART_THRESHOLDS.low) return 'low';
  if (value < HEART_THRESHOLDS.mid) return 'mid';
  return 'ok';
};
