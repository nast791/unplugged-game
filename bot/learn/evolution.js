/**
 * Мутация и статистика эволюционного цикла (`.docs/bot-genes/genes-design.md` §1, §17).
 *
 * Здесь только чистая арифметика: выбор генов, мутация по правилам (`10% → 0`, `90% → ×U(0.85,1.15)`,
 * `0 → значение сида 5%`, связки 20%), парная дельта двух прогонов на одних сидах и порог Бонферрони.
 * Прогоны поиском, сохранение чемпиона и поколения — в `bot/learn/evolve.js`.
 */
export const MUTATION = {
  /** Положительный ген: столько шансов выключить его в ноль. */
  zero: 0.1,
  /** Нулевой ген: столько шансов включить его обратно в значение сида (не в дефолт). */
  turnOn: 0.05,
  /** Рабочий шаг мутации положительного гена — множитель. */
  scale: [0.85, 1.15],
  /** Расширенный шаг финалиста (-40%…+40%); включается аргументом `--wide`. */
  broad: [0.7, 1.4],
  /** Шанс добавить к выбранному гену его связанную пару. */
  link: 0.2,
  /** Обратно включённый ген и результат умножения не уходят ниже этого (кроме нуля). */
  minPositive: 0.05,
  /** Потолок мутации: вес не улетает в бесконечность. */
  maxValue: 20,
};

/** Гены, которые нельзя выключать в ноль: ноль там — тупик/потеря смысла (схема, §1). */
export const MIN_ONE = new Set(['finish', 'heroTarget', 'target', 'overkill', 'movePassIdle']);

/** Шкала `attack` — единица героя, не стиль: мутации не подлежит (схема, §1). */
export const FROZEN_KEYS = new Set(['attack']);

/** Связки, которые мутируют вместе с вероятностью `MUTATION.link`: обмен и якорь, стена и её пол. */
export const LINKS = [
  ['swap', 'anchor'],
  ['guard', 'guardFloor'],
];

/** Детерминированный ГПСЧ (тот же mulberry32, что у игрового `createRng`, но с явным состоянием). */
export const makeRng = seed => {
  let state = (Number(seed) || 1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

/** Перемешать копию массива: Фишер — Йетс на переданном ГПСЧ. */
const shuffle = (items, rng) => {
  const out = [...items];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const pick = Math.floor(rng() * (index + 1));
    [out[index], out[pick]] = [out[pick], out[index]];
  }
  return out;
};

/** Ключи, которые можно мутировать: всё из набора, кроме замороженных. */
export const mutableKeys = (genes, keys = null) => {
  const base = (genes ? Object.keys(genes) : []).filter(key => !FROZEN_KEYS.has(key));
  if (keys == null) return base;
  const wanted = new Set(String(keys).split(',').map(value => value.trim()).filter(Boolean));
  return base.filter(key => wanted.has(key));
};

/**
 * Выбрать гены под мутацию: явный список (если дан) либо `count` случайных из доступных.
 * Список не расширяется, если в нём есть неизвестные ключи: их отбрасывает `mutableKeys`.
 */
export const chooseKeys = (genes, { keys = null, count = 8, rng }) => {
  const allowed = mutableKeys(genes, keys);
  if (keys != null) return allowed;
  const wanted = Math.max(0, Math.min(allowed.length, Math.trunc(Number(count) || 0)));
  return shuffle(allowed, rng).slice(0, wanted);
};

/**
 * Мутировать геном по правилам `.docs/bot-genes/genes-design.md` §1.
 * `champion` — полный набор (героя/тела), `seedGenes` — сид для обратного включения нулей.
 * Возвращает новый набор, список изменений и флаг `changed`; исходный объект не меняется.
 */
export const mutateGenome = (
  champion,
  seedGenes,
  rng,
  {
    keys = null,
    count = 8,
    scale = MUTATION.scale,
    zeroRate = MUTATION.zero,
    turnOn = MUTATION.turnOn,
    linkRate = MUTATION.link,
    minPositive = MUTATION.minPositive,
    maxValue = MUTATION.maxValue,
    floors = MIN_ONE,
  } = {},
) => {
  const allowed = new Set(mutableKeys(champion, null));
  const chosen = chooseKeys(champion, { keys, count, rng });
  const selected = new Set(chosen);
  for (const key of chosen) {
    if (rng() >= linkRate) continue;
    const pair = LINKS.find(entry => entry.includes(key));
    if (pair == null) continue;
    const partner = pair[0] === key ? pair[1] : pair[0];
    if (allowed.has(partner)) selected.add(partner);
  }

  const genes = { ...champion };
  const mutations = [];
  for (const key of selected) {
    const from = Number(champion[key]) || 0;
    let to = from;
    if (from === 0) {
      if (rng() < turnOn) {
        const seed = Number(seedGenes?.[key]) || 0;
        if (seed > 0) to = seed;
      }
    } else if (rng() < zeroRate) {
      to = 0;
    } else {
      const [low, high] = scale;
      to = from * (Number(low) + rng() * (Number(high) - Number(low)));
    }
    if (floors.has(key) && to < 1) to = 1;
    if (to > 0 && to < minPositive) to = minPositive;
    if (to > maxValue) to = maxValue;
    to = Math.round(to * 1000) / 1000;
    if (to !== from) {
      genes[key] = to;
      mutations.push({ key, from, to });
    }
  }
  return { genes, changed: mutations.length > 0, mutations };
};

/**
 * Парная дельта по одним и тем же сидам: `baseline` и `candidate` — массивы исходов `1/0` (или `null`
 * для недогранной партии). Возвращает число пар, среднюю дельту, стандартную ошибку и t.
 */
export const pairedDelta = (baseline, candidate) => {
  const size = Math.min(baseline?.length ?? 0, candidate?.length ?? 0);
  const diffs = [];
  for (let index = 0; index < size; index += 1) {
    const left = baseline[index];
    const right = candidate[index];
    if (left == null || right == null) continue;
    diffs.push(Number(right) - Number(left));
  }
  const n = diffs.length;
  const mean = n > 0 ? diffs.reduce((sum, value) => sum + value, 0) / n : 0;
  const variance =
    n > 1 ? diffs.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (n - 1) : 0;
  const sd = Math.sqrt(variance);
  const se = n > 0 ? sd / Math.sqrt(n) : 0;
  const t = se > 0 ? mean / se : mean > 0 ? Infinity : 0;
  return {
    n,
    mean,
    sd,
    se,
    t,
    up: diffs.filter(value => value > 0).length,
    down: diffs.filter(value => value < 0).length,
    same: diffs.filter(value => value === 0).length,
  };
};

/**
 * Квантиль нормального распределения (Acklam, 2004): нужен только для порога Бонферрони. Точность
 * порядка 1e-9 в хвосте; других потребителей у функции нет.
 */
export const normalQuantile = p => {
  const prob = Math.max(1e-12, Math.min(1 - 1e-12, Number(p)));
  if (prob === 0.5) return 0;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const low = 0.02425;
  const high = 1 - low;
  if (prob < low) {
    const q = Math.sqrt(-2 * Math.log(prob));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (prob > high) {
    const q = Math.sqrt(-2 * Math.log(1 - prob));
    return -(
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  const q = prob - 0.5;
  const r = q * q;
  return (
    ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
  );
};

/** Порог Бонферрони для `candidates` кандидатов (двусторонний, `alpha`). */
export const thresholdFor = (candidates, alpha = 0.05) =>
  normalQuantile(1 - Math.max(1e-9, Math.min(0.5, Number(alpha) || 0.05)) / (2 * Math.max(1, Number(candidates) || 1)));

/** Принять лучшего кандидата можно только при положительной дельте и t не ниже порога. */
export const accepted = (stats, threshold) =>
  Number.isFinite(Number(stats?.mean)) && Number(stats.mean) > 0 && Number(stats?.t) >= Number(threshold);

/**
 * Отбор по эффекту, а не по значимости: парная дельта не ниже порога (доли; 0.05 = +5 п.п.).
 * Нужен, когда решение принимают по размеру выигрыша, а не по t; знак уже задан порогом.
 */
export const acceptedDelta = (stats, minDelta) =>
  Number.isFinite(Number(stats?.mean)) && Number(stats.mean) >= Number(minDelta) - 1e-12;
