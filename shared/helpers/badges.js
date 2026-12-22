/**
 * Бейджи партии: каталог для окна итогов. Проверки живут здесь, а `results.js` только отбирает
 * подходящие и сортирует по приоритету (меньше — важнее). Приоритет — редкость: 1 у самого редкого
 * и сложно достижимого бейджа, дальше по возрастанию частоты; бейджи редких форматов стоят ближе к
 * началу. Режимы — форматы партии (`results.format`).
 */
const statOf = (entry, key) => Number(entry?.stats?.[key]) || 0;

const playersOf = results => results?.players ?? [];

const winnerOf = results =>
  results?.finished === true && results?.winner != null ? String(results.winner) : null;

const isWinner = (entry, results) => winnerOf(results) === String(entry?.playerId);

const topValue = (players, getter) => Math.max(0, ...players.map(entry => Number(getter(entry)) || 0));
const bottomValue = (players, getter) =>
  Math.min(...players.map(entry => Number(getter(entry)) || 0));

const isTop = (entry, results, getter) => {
  const players = playersOf(results);
  const value = Number(getter(entry)) || 0;
  return value > 0 && value >= topValue(players, getter);
};

const isBottom = (entry, results, getter) => {
  const players = playersOf(results);
  const value = Number(getter(entry)) || 0;
  return value <= bottomValue(players, getter);
};

const firstOutId = results => {
  const out = playersOf(results)
    .filter(entry => Number(entry.outSeq) > 0)
    .sort((left, right) => Number(left.outSeq) - Number(right.outSeq));
  return out[0]?.playerId == null ? null : String(out[0].playerId);
};

const teamMates = (entry, results) => {
  const players = playersOf(results);
  if (entry?.team == null) return [];
  return players.filter(player => String(player.team) === String(entry.team));
};

const winningTeam = results => {
  const winnerId = winnerOf(results);
  if (winnerId == null) return [];
  const winner = playersOf(results).find(entry => String(entry.playerId) === winnerId);
  if (!winner || winner.team == null) return [];
  return playersOf(results).filter(entry => String(entry.team) === String(winner.team));
};

/**
 * Каталог из 20 бейджей в порядке приоритета: от самых редких и сложно достижимых к самым частым.
 * `modes` отсутствует — бейдж доступен в любом формате; иначе только в перечисленных (`ffa` — каждый
 * сам за себя, `teams_2v2` — командная игра).
 */
export const BADGES = [
  {
    id: 'last_hero',
    title: 'Последний герой',
    description: 'Выиграл партию в одиночку после гибели напарника',
    priority: 1,
    modes: ['teams_2v2'],
    check: (entry, results) => {
      if (!isWinner(entry, results)) return false;
      const mates = teamMates(entry, results);
      if (mates.length !== 2) return false;
      const partner = mates.find(mate => String(mate.playerId) !== String(entry.playerId));
      return Boolean(partner) && partner.alive !== true;
    },
  },
  {
    id: 'united_front',
    title: 'Единый фронт',
    description: 'Команда победила, не потеряв ни одного из двух главных героев',
    priority: 2,
    modes: ['teams_2v2'],
    check: (entry, results) => {
      if (!isWinner(entry, results)) return false;
      const team = winningTeam(results);
      return team.length === 2 && team.every(player => player.alive === true);
    },
  },
  {
    id: 'headhunter',
    title: 'Охотник за головами',
    description: 'Добил 2 и более вражеских героев в одном матче',
    priority: 3,
    modes: ['ffa'],
    check: entry => statOf(entry, 'heroKills') >= 2,
  },
  {
    id: 'empty_pockets',
    title: 'Пустые карманы',
    description: 'Завершил свой ход без единой карты в руке 3 и более раз за партию',
    priority: 4,
    check: entry => statOf(entry, 'emptyHandTurns') >= 3,
  },
  {
    id: 'marathoner',
    title: 'Марафонец',
    description: 'Довёл игру до полного истощения своей колоды, но всё равно победил',
    priority: 5,
    check: (entry, results) =>
      isWinner(entry, results) && entry?.deckLeft != null && Number(entry.deckLeft) === 0,
  },
  {
    id: 'tourist',
    title: 'Турист',
    description:
      'Прошёл больше всех клеток и посетил разные земли, но нанёс меньше всех урона',
    priority: 6,
    check: (entry, results) =>
      (entry?.visitedTerrains ?? []).length >= 2 &&
      isTop(entry, results, player => statOf(player, 'cellsMoved')) &&
      isBottom(entry, results, player => statOf(player, 'damageDealt')),
  },
  {
    id: 'unlucky',
    title: 'Невезучий',
    description: 'Проиграл все схватки, в которых сам выступал атакующим',
    priority: 7,
    check: entry => {
      const attacks = statOf(entry, 'combatsAsAttacker');
      return attacks > 0 && statOf(entry, 'combatsLostAsAttacker') >= attacks;
    },
  },
  {
    id: 'untouchable',
    title: 'Неприкасаемый',
    description: 'За первые 3 раунда игры не получил ни одной единицы урона',
    priority: 8,
    check: (entry, results) => {
      if ((Number(results?.round) || 0) < 3) return false;
      const passed = entry.alive === true || (Number(entry.diedRound) || 0) > 3;
      const firstDamageRound = statOf(entry, 'firstDamageRound');
      return passed && (firstDamageRound === 0 || firstDamageRound > 3);
    },
  },
  {
    id: 'against_all_odds',
    title: 'Вопреки всему',
    description: 'Победил, получив за матч больше всех урона среди всех участников',
    priority: 9,
    check: (entry, results) =>
      isWinner(entry, results) && isTop(entry, results, player => statOf(player, 'damageTaken')),
  },
  {
    id: 'on_a_razor_edge',
    title: 'На волоске',
    description: 'Победил, имея меньше 3 единиц здоровья',
    priority: 10,
    check: (entry, results) =>
      isWinner(entry, results) && Number(entry?.hp) > 0 && Number(entry?.hp) < 3,
  },
  {
    id: 'warmup_king',
    title: 'Король разминки',
    description: 'Нанес первый удар в партии, но выбыл самым первым',
    priority: 11,
    check: (entry, results) =>
      results?.firstDamageBy != null &&
      String(results.firstDamageBy) === String(entry.playerId) &&
      String(firstOutId(results)) === String(entry.playerId),
  },
  {
    id: 'second_wind',
    title: 'Второе дыхание',
    description: 'Восстановил больше всех здоровья за матч',
    priority: 12,
    check: (entry, results) => isTop(entry, results, player => statOf(player, 'healed')),
  },
  {
    id: 'all_rounder',
    title: 'Универсал',
    description:
      'Разыграл за матч карты всех четырёх типов и победил',
    priority: 13,
    check: (entry, results) =>
      isWinner(entry, results) &&
      ['cardsPlayedAttack', 'cardsPlayedDefense', 'cardsPlayedHybrid', 'cardsPlayedEffect'].every(
        key => statOf(entry, key) > 0,
      ),
  },
  {
    id: 'punching_bag',
    title: 'Магнит для тумаков',
    description: 'Получил больше всех урона в матче и выбыл первым',
    priority: 14,
    check: (entry, results) =>
      String(firstOutId(results)) === String(entry.playerId) &&
      isTop(entry, results, player => statOf(player, 'damageTaken')),
  },
  {
    id: 'sniper',
    title: 'Снайпер',
    description:
      'Нанес больше всех урона атаками с дистанции',
    priority: 15,
    check: (entry, results) =>
      isTop(entry, results, player => statOf(player, 'rangedDamageDealt')),
  },
  {
    id: 'first_blood',
    title: 'Первая кровь',
    description: 'Нанес первый чистый урон по здоровью в этой партии',
    priority: 16,
    check: (entry, results) =>
      results?.firstDamageBy != null &&
      String(results.firstDamageBy) === String(entry.playerId),
  },
  {
    id: 'elusive',
    title: 'Неуловимый',
    description: 'Прошёл наибольшее количество клеток по полю за игру',
    priority: 17,
    check: (entry, results) => isTop(entry, results, player => statOf(player, 'cellsMoved')),
  },
  {
    id: 'bookworm',
    title: 'Книжный червь',
    description: 'Добрал больше всех дополнительных карт эффектами за партию',
    priority: 18,
    check: (entry, results) =>
      isTop(entry, results, player => statOf(player, 'cardsDrawnExtra')),
  },
  {
    id: 'effect_master',
    title: 'Мастер эффектов',
    description: 'Разыграл больше всех карт эффектов за партию',
    priority: 19,
    check: (entry, results) =>
      isTop(entry, results, player => statOf(player, 'cardsPlayedEffect')),
  },
  {
    id: 'traveler',
    title: 'Путешественник',
    description: 'Посетил 6 и больше разных типов земель за партию',
    priority: 20,
    check: entry => (entry?.visitedTerrains ?? []).length >= 6,
  },
];

/** Публичная часть описания без функции проверки — её получают окно итогов и тесты. */
export const publicBadge = ({ id, title, description, priority }) => ({
  id,
  title,
  description,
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
        .map(publicBadge),
    ]),
  );
};
