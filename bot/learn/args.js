/** Аргументы обучения и диагностики: `--имя=значение`, иначе умолчание. Годится и для чисел, и для строк. */
export const numberArg = (name, fallback) => {
  const found = process.argv.find(value => value.startsWith(`--${name}=`));
  const value = found == null ? Number.NaN : Number(found.slice(name.length + 3));
  return Number.isFinite(value) ? value : fallback;
};

export const stringArg = (name, fallback) => {
  const found = process.argv.find(value => value.startsWith(`--${name}=`));
  return found == null ? fallback : found.slice(name.length + 3);
};

/** Список чисел из `--имя=1,2,3`: пустое и нечисловое выбрасывается, порядок сохраняется. */
export const numberListArg = (name, fallback = []) => {
  const raw = stringArg(name, null);
  if (raw == null) return fallback;
  const list = raw
    .split(',')
    .map(value => Number(value.trim()))
    .filter(value => Number.isFinite(value));
  return list.length > 0 ? list : fallback;
};
