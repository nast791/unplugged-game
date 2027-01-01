/**
 * Бейджи партии: каталог для окна итогов. Проверки живут здесь, а `results.js` только отбирает
 * подходящие и сортирует по приоритету (меньше — важнее). Приоритет — редкость: 1 у самого редкого
 * и сложно достижимого бейджа, дальше по возрастанию частоты; бейджи редких форматов стоят ближе к
 * началу. Режимы — форматы партии (`results.format`).
 */
const statOf = (entry, key) => Number(entry?.stats?.[key]) || 0;

/** Глаголы прошедшего времени в описаниях бейджей — для женского рода героя. */
const FEMALE_FORMS = [
  ['Выиграл', 'Выиграла'],
  ['Совершил', 'Совершила'],
  ['Добил', 'Добила'],
  ['Завершил', 'Завершила'],
  ['Проиграл', 'Проиграла'],
  ['Получил', 'Получила'],
  ['Нанес', 'Нанесла'],
  ['Выступил', 'Выступила'],
  ['Восстановил', 'Восстановила'],
  ['Наложил', 'Наложила'],
  ['Создал', 'Создала'],
  ['Довёл', 'Довела'],
  ['Сыграл', 'Сыграла'],
  ['Держал', 'Держала'],
  ['Прошёл', 'Прошла'],
  ['Разыграл', 'Разыграла'],
  ['Заблокировал', 'Заблокировала'],
  ['Победил', 'Победила'],
  ['Сбросил', 'Сбросила'],
  ['Посетил', 'Посетила'],
  ['выступал', 'выступала'],
  ['победил', 'победила'],
  ['восстановил', 'восстановила'],
  ['получил', 'получила'],
  ['проиграл', 'проиграла'],
  ['нанёс', 'нанесла'],
  ['сам ', 'сама '],
];

const descriptionFor = (description, gender) => {
  let out = String(description ?? '');
  if (!['female', 'f'].includes(String(gender))) return out;
  for (const [male, female] of FEMALE_FORMS) out = out.replaceAll(male, female);
  return out;
};

const countOf = (entry, key) =>
  Object.values(entry?.[key] ?? {}).reduce((sum, value) => sum + (Number(value) || 0), 0);

const distinctCountOf = (entry, key) => Object.keys(entry?.[key] ?? {}).length;

const playersOf = results => results?.players ?? [];

const winnerOf = results =>
  results?.finished === true && results?.winner != null ? String(results.winner) : null;

const isWinner = (entry, results) => winnerOf(results) === String(entry?.playerId);

/**
 * Каталог из 36 бейджей в порядке приоритета: от самых редких и сложно достижимых к самым частым.
 * `modes` отсутствует — бейдж доступен в любом формате; иначе только в перечисленных (`ffa` — каждый
 * сам за себя, `teams_2v2` — командная игра).
 */
export const BADGES = [
  {
    id: 'ghost',
    title: 'Призрак',
    description: 'Выиграл, не пройдя шагом ни одной клетки, но хотя бы раз телепортировавшись',
    priority: 1,
    check: (entry, results) =>
      isWinner(entry, results) &&
      statOf(entry, 'cellsMoved') === 0 &&
      statOf(entry, 'teleports') >= 1,
  },
  {
    id: 'illusionist',
    title: 'Иллюзионист',
    description: 'Совершил 10 и более телепортаций',
    priority: 2,
    check: entry => statOf(entry, 'teleports') >= 10,
  },
  {
    id: 'headhunter',
    title: 'Охотник за головами',
    description: 'Добил 2 и более вражеских героев',
    priority: 3,
    modes: ['ffa'],
    check: entry => statOf(entry, 'heroKills') >= 2,
  },
  {
    id: 'empty_pockets',
    title: 'Пустые карманы',
    description: 'Завершил свой ход без единой карты в руке 3 и более раз',
    priority: 4,
    check: entry => statOf(entry, 'emptyHandTurns') >= 3,
  },
  {
    id: 'unlucky',
    title: 'Невезучий',
    description: 'Проиграл все схватки, в которых сам выступал атакующим',
    priority: 5,
    check: entry => {
      const attacks = statOf(entry, 'combatsAsAttacker');
      return attacks > 0 && statOf(entry, 'combatsLostAsAttacker') >= attacks;
    },
  },
  {
    id: 'double_diagnosis',
    title: 'Двойной диагноз',
    description: 'Получил 2 и более разных негативных статуса',
    priority: 6,
    check: entry => distinctCountOf(entry, 'statusesReceived') >= 2,
  },
  {
    id: 'unscathed_win',
    title: 'Без единой царапины',
    description: 'Выиграл, не получив урона',
    priority: 7,
    check: (entry, results) => isWinner(entry, results) && statOf(entry, 'damageTaken') === 0,
  },
  {
    id: 'punisher',
    title: 'Каратель',
    description: 'Нанес 30 и более урона',
    priority: 8,
    check: entry => statOf(entry, 'damageDealt') >= 30,
  },
  {
    id: 'duelist',
    title: 'Дуэлянт',
    description: 'Выступил атакующим в 13 и более битвах',
    priority: 9,
    check: entry => statOf(entry, 'combatsAsAttacker') >= 13,
  },
  {
    id: 'anti_mage',
    title: 'Антимаг',
    description: 'Выиграл, не сыграв ни одной карты эффектов',
    priority: 10,
    check: (entry, results) => isWinner(entry, results) && statOf(entry, 'cardsPlayedEffect') === 0,
  },
  {
    id: 'second_wind',
    title: 'Второе дыхание',
    description: 'Восстановил 6 и более единиц здоровья',
    priority: 11,
    check: entry => statOf(entry, 'healed') >= 6,
  },
  {
    id: 'spellcaster',
    title: 'Заклинатель',
    description: 'Наложил 5 и более статусов',
    priority: 12,
    check: entry => countOf(entry, 'statusesApplied') >= 5,
  },
  {
    id: 'gardener',
    title: 'Садовник',
    description: 'Создал 3 и более клетки временной земли',
    priority: 13,
    check: entry => countOf(entry, 'terrainsCreated') >= 3,
  },
  {
    id: 'diplomat',
    title: 'Дипломат',
    description: 'Выиграл, не сыграв ни одной карты атаки',
    priority: 14,
    check: (entry, results) => isWinner(entry, results) && statOf(entry, 'cardsPlayedAttack') === 0,
  },
  {
    id: 'marathoner',
    title: 'Марафонец',
    description: 'Довёл свою колоду до полного истощения, но всё равно победил',
    priority: 15,
    check: (entry, results) =>
      isWinner(entry, results) && entry?.deckLeft != null && Number(entry.deckLeft) === 0,
  },
  {
    id: 'jack_of_all_trades',
    title: 'Мастер на все руки',
    description: 'Сыграл 10 и более гибридных карт',
    priority: 16,
    check: entry => statOf(entry, 'cardsPlayedHybrid') >= 10,
  },
  {
    id: 'vampire',
    title: 'Вампир',
    description: 'Нанес 20 и более урона и восстановил 4 и более здоровья',
    priority: 17,
    check: entry =>
      statOf(entry, 'damageDealt') >= 20 && statOf(entry, 'healed') >= 4,
  },
  {
    id: 'last_leaf',
    title: 'На дне',
    description: 'Получил 5 и более урона от истощения',
    priority: 18,
    check: entry => statOf(entry, 'exhaustionDamage') >= 5,
  },
  {
    id: 'empty_hand_win',
    title: 'С пустыми руками',
    description: 'Выиграл с пустой рукой',
    priority: 19,
    check: (entry, results) => isWinner(entry, results) && Number(entry?.handLeft) === 0,
  },
  {
    id: 'untouchable',
    title: 'Неприкасаемый',
    description: 'За первые 3 раунда не получил ни одной единицы урона',
    priority: 20,
    check: (entry, results) => {
      if ((Number(results?.round) || 0) < 3) return false;
      const passed = entry.alive === true || (Number(entry.diedRound) || 0) > 3;
      const firstDamageRound = statOf(entry, 'firstDamageRound');
      return passed && (firstDamageRound === 0 || firstDamageRound > 3);
    },
  },
  {
    id: 'titan',
    title: 'Титан',
    description: 'Выиграл с полным здоровьем',
    priority: 21,
    check: (entry, results) =>
      isWinner(entry, results) &&
      Number(entry?.maxHp) > 0 &&
      Number(entry?.hp) === Number(entry?.maxHp),
  },
  {
    id: 'hoarder',
    title: 'Барахольщик',
    description: 'Держал в руке 9 и более карт',
    priority: 22,
    check: entry => statOf(entry, 'maxHand') >= 9,
  },
  {
    id: 'elusive',
    title: 'Мастер кайта',
    description: 'Прошёл 100 и более клеток',
    priority: 23,
    check: entry => statOf(entry, 'cellsMoved') >= 100,
  },
  {
    id: 'long_game',
    title: 'Вечный бой',
    description: 'Выиграл партию длиной 17 и более раундов',
    priority: 24,
    check: (entry, results) =>
      isWinner(entry, results) && (Number(results?.round) || 0) >= 17,
  },
  {
    id: 'reaper',
    title: 'Жнец',
    description: 'Добил 5 и более вражеских бойцов',
    priority: 25,
    check: entry => statOf(entry, 'kills') >= 5,
  },
  {
    id: 'effect_master',
    title: 'Мастер эффектов',
    description: 'Разыграл 6 и более карт эффектов',
    priority: 26,
    check: entry => statOf(entry, 'cardsPlayedEffect') >= 6,
  },
  {
    id: 'hammer_of_fate',
    title: 'Молот судьбы',
    description: 'Нанес 7 и более урона одним действием',
    priority: 27,
    check: entry => statOf(entry, 'maxHit') >= 7,
  },
  {
    id: 'impenetrable',
    title: 'Непробиваемый',
    description: 'Заблокировал 6 и более урона в одной битве',
    priority: 28,
    check: entry => statOf(entry, 'maxBlocked') >= 6,
  },
  {
    id: 'stay_at_home',
    title: 'Домосед',
    description: 'Выиграл, пройдя не более 10 клеток',
    priority: 29,
    check: (entry, results) => isWinner(entry, results) && statOf(entry, 'cellsMoved') <= 10,
  },
  {
    id: 'economist',
    title: 'Экономист',
    description: 'Выиграл, сыграв не более 9 карт',
    priority: 30,
    check: (entry, results) => isWinner(entry, results) && statOf(entry, 'cardsPlayed') <= 9,
  },
  {
    id: 'on_a_razor_edge',
    title: 'На волоске',
    description: 'Победил, имея меньше 3 единиц здоровья',
    priority: 31,
    check: (entry, results) =>
      isWinner(entry, results) && Number(entry?.hp) > 0 && Number(entry?.hp) < 3,
  },
  {
    id: 'no_defense',
    title: 'Без страховки',
    description: 'Выиграл, не сыграв ни одной карты защиты',
    priority: 32,
    check: (entry, results) =>
      isWinner(entry, results) && statOf(entry, 'cardsPlayedDefense') === 0,
  },
  {
    id: 'surgeon',
    title: 'Хирург',
    description: 'Выиграл 5 и более атак и не проиграл ни одной',
    priority: 33,
    check: entry =>
      statOf(entry, 'combatsAsAttacker') >= 5 &&
      statOf(entry, 'combatsLostAsAttacker') === 0,
  },
  {
    id: 'gravedigger',
    title: 'Могильщик',
    description: 'Сбросил 6 и более карт',
    priority: 34,
    check: entry => statOf(entry, 'cardsDiscarded') >= 6,
  },
  {
    id: 'sniper',
    title: 'Снайпер',
    description: 'Нанес 13 и более урона атаками с дистанции',
    priority: 35,
    check: entry => statOf(entry, 'rangedDamageDealt') >= 13,
  },
  {
    id: 'traveler',
    title: 'Путешественник',
    description: 'Посетил 8 и более разных типов земель',
    priority: 36,
    check: entry => (entry?.visitedTerrains ?? []).length >= 8,
  },
];

/** Публичная часть описания без функции проверки — её получают окно итогов и тесты. */
export const publicBadge = ({ id, title, description, priority }, gender = null) => ({
  id,
  title,
  description: descriptionFor(description, gender),
  priority,
});

/** Бейджи участника в порядке приоритета: сначала самые редкие и сложно достижимые. */
export const badgeGroups = results => {
  const players = playersOf(results);
  const format = String(results?.format ?? '');
  return new Map(
    players.map(entry => [
      String(entry.playerId),
      BADGES.filter(badge => {
        if (badge.modes && !badge.modes.includes(format)) return false;
        return badge.check(entry, results);
      })
        .sort((left, right) => left.priority - right.priority)
        .map(badge => publicBadge(badge, entry.gender)),
    ]),
  );
};
