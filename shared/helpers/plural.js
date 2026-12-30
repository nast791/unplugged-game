/** Русское согласование числа со словом: `plural(2, 'клетка', 'клетки', 'клеток')` → «клетки». */
export const plural = (count, one, few, many) => {
  const abs = Math.abs(Number(count) || 0) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
};
