/**
 * Сложность героя (`difficulty`, 1–5) — оценка **освоения и игры**, а не силы. Считается из структуры
 * пака: сколько разных условий, эффектов, долгих состояний, исключений и решений игрок должен держать
 * в голове. Числа здоровья и урона сюда не входят — они про баланс, а не про сложность.
 *
 * Базовые факты и действия есть у всех героев, они не добавляют сложности; считаем только «сверх базы».
 * Веса и пороги — правило владельца (`m02600`), меняются вместе с `.docs/hero-algorithm.md` §5.
 */
const BASE_FACTS = ['COMBAT', 'FIGHTERS', 'PICKED'];
const BASE_ACTIONS = ['SET_CARDS', 'SET_COMBAT', 'SET_HEALTH', 'SET_MOVEMENT', 'SET_TARGETING'];

/** Пороги «сырого» балла → сложность 1–5. */
export const DIFFICULTY_BANDS = [
  { below: 14, value: 1 },
  { below: 17, value: 2 },
  { below: 21, value: 3 },
  { below: 29, value: 4 },
  { below: Number.POSITIVE_INFINITY, value: 5 },
];

/** Все правила героя: умение и карты. */
const rulesOf = hero => [
  ...(hero?.skill?.rules ?? []),
  ...(hero?.cards ?? []).flatMap(card => card.rules ?? []),
];

/**
 * Метрики сложности пака.
 * @param {object} hero пак героя с колодой (`cards`)
 */
export const heroDifficultyMetrics = hero => {
  const rules = rulesOf(hero);
  const facts = new Set(
    rules.flatMap(rule => (rule.when ?? []).map(when => when.fact)).filter(Boolean),
  );
  const actions = new Set(
    rules.flatMap(rule => (rule.then ?? []).map(then => then.action)).filter(Boolean),
  );
  const exoticFacts = [...facts].filter(fact => !BASE_FACTS.includes(fact)).length;
  const exoticActions = [...actions].filter(action => !BASE_ACTIONS.includes(action)).length;
  // долгое состояние: предметы с состояниями/счётчиком и всё, что игрок держит в голове ходами
  const stateful = (hero?.items ?? []).filter(
    item => item.state || item.states || item.display === 'counter',
  ).length;
  const thenActions = rules.flatMap(rule => rule.then ?? []);
  // исключения из базовых правил: телепорт мимо запретов, переопределение лимита руки
  const exceptions = thenActions.filter(then => then.ignoreForbids === true).length;
  // решения игрока: окна выбора цели/эффекта
  const choices = thenActions.filter(
    then => then.action === 'SET_TARGETING' || (then.action === 'SET_COMBAT' && then.op === 'choice'),
  ).length;

  const raw =
    exoticFacts * 1.2 + exoticActions + stateful * 2 + exceptions * 2 + choices * 0.5 + rules.length / 3;

  return {
    rules: rules.length,
    facts: facts.size,
    actions: actions.size,
    exoticFacts,
    exoticActions,
    stateful,
    exceptions,
    choices,
    raw: Math.round(raw * 10) / 10,
  };
};

/**
 * Рекомендованная сложность пака и метрики, из которых она вышла.
 * @param {object} hero пак героя с колодой (`cards`)
 */
export const suggestedHeroDifficulty = hero => {
  const metrics = heroDifficultyMetrics(hero);
  const band = DIFFICULTY_BANDS.find(entry => metrics.raw < entry.below) ?? DIFFICULTY_BANDS.at(-1);
  return { value: band.value, metrics };
};
