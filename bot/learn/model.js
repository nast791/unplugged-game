/**
 * Чистая арифметика оценки: сумма модели, точность, обучение и температура листа.
 *
 * Вынесено из `bot/learn/train.js`, чтобы одним кодом считались и артефакт, и диагностика
 * (`bot/tools/offset-ab.js`): парный A/B смещения обязан идти **теми же** функциями, что и обучение,
 * иначе сравниваются два разных фита. Здесь нет ни файлов, ни партий — только числа.
 *
 * Единицы. Тренер работает в «единицах тренера»: `raw = Σ w·f + offset·k/2`, где `k` — множитель
 * смещения (1 — как в артефакте). Артефакт хранит веса удвоенными, поэтому лист видит
 * `2·dot + offset·k`: знак у обоих выражений один, а логистическая регрессия к масштабу нечувствительна.
 */

/** Скалярное произведение признаков на веса: `names` — порядок признаков в строке выборки. */
export const dotOf = (names, weights, features) => {
  let total = 0;
  for (let index = 0; index < names.length; index += 1) {
    total += (Number(weights?.[names[index]]) || 0) * (Number(features[index]) || 0);
  }
  return total;
};

/**
 * Сумма модели в единицах тренера: признаки плюс **смещение** (`outsideWorth`) с множителем `offsetScale`.
 * `offset` в строке может отсутствовать (выборки до §88) — тогда это ноль, а не ошибка.
 */
export const rawOf = (row, names, weights, offsetScale = 1) =>
  dotOf(names, weights, row.features) +
  ((Number(row.offset) || 0) * (Number(offsetScale) || 0)) / 2;

/** Доля строк, где знак суммы совпал с подписью: та же метрика, что печатает обучение. */
export const accuracyOf = (rows, names, weights, offsetScale = 1) => {
  if (rows.length === 0) return 0;
  let hits = 0;
  for (const row of rows) {
    if ((rawOf(row, names, weights, offsetScale) > 0 ? 1 : 0) === row.label) hits += 1;
  }
  return hits / rows.length;
};

/** Веса «ничего не выучено»: у всех признаков ноль. */
export const emptyWeights = names => Object.fromEntries(names.map(name => [name, 0]));

/**
 * Стартовые веса из артефакта листа (`bot/play/value-weights.js`): артефакт хранит веса удвоенными,
 * а тренер работает в своих единицах, поэтому делим на 2. Признаки, которых в артефакте нет, — ноль.
 */
export const weightsFromArtifact = (names, artifact) => {
  const weights = emptyWeights(names);
  const source = artifact != null && typeof artifact === 'object' ? artifact : {};
  for (const name of names) {
    const value = Number(source[name]);
    if (Number.isFinite(value)) weights[name] = value / 2;
  }
  return weights;
};

const sigmoid = value => 1 / (1 + Math.exp(-value));

/**
 * Логистическая регрессия с L2: обычный градиентный спуск по выборке, как в `train.js`.
 * `weights` можно передать снаружи (свип стартует с нулей, A/B — тоже: фит детерминирован,
 * поэтому две дорожки на одних строках сравнимы).
 */
export const fit = (
  rows,
  names,
  { epochs = 400, rate = 0.05, l2 = 0.001, offsetScale = 1, weights = null, onEpoch = null } = {},
) => {
  const trained = weights == null ? emptyWeights(names) : { ...weights };

  for (let epoch = 0; epoch < epochs; epoch += 1) {
    for (const row of rows) {
      // Вес строки — кратность для реальных партий: их мало, и без множителя они тонут в самоигре.
      // Строки самоигры веса не несут — у них 1, поэтому прежнее обучение не меняется.
      const rawWeight = Number(row.weight);
      const weight = Number.isFinite(rawWeight) && rawWeight >= 0 ? rawWeight : 1;
      const error = sigmoid(rawOf(row, names, trained, offsetScale)) - row.label;
      for (let index = 0; index < names.length; index += 1) {
        const name = names[index];
        const feature = Number(row.features[index]) || 0;
        trained[name] -= rate * weight * (error * feature + l2 * trained[name]);
      }
    }
    if (onEpoch != null) onEpoch(epoch + 1, trained);
  }
  return trained;
};

/** Процентиль по уже отсортированному массиву: доля позиций ниже границы. */
export const percentileOf = (sorted, share) =>
  sorted.length === 0 ? 0 : sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];

/**
 * Температура листа (`bot/play/value.js: scaleOf`, §72): 90-й процентиль |суммы| **в артефактных
 * единицах** (`2·dot + offset·k`), делённый на 1,5. Позиций за `tanh(±1,5)` остаётся десятая часть,
 * и производная там ещё живая.
 */
export const scaleOfRows = (rows, names, weights, offsetScale = 1) => {
  const stored = rows
    .map(row => Math.abs(2 * dotOf(names, weights, row.features) + (Number(row.offset) || 0) * offsetScale))
    .sort((left, right) => left - right);
  return Math.max(0.5, Math.round((percentileOf(stored, 0.9) / 1.5) * 1000) / 1000);
};
