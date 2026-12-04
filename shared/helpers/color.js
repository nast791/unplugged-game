/**
 * Относительная яркость цвета (0 — чёрный, 1 — белый). По ней выбирают цвет подписи на плашке
 * героя и цвет узора земли: у светлой заливки текст тёмный, у тёмной — светлый (`.docs/terrain.md`).
 * Один расчёт на контент земель и на клиент, чтобы палитра не держала свою копию.
 */
export const colorLuminance = color => {
  const hex = String(color ?? '').replace('#', '');
  if (hex.length !== 6) return 1;
  const channels = [0, 2, 4].map(index => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};

export default colorLuminance;
