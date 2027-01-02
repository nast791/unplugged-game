import { rules } from '#shared/constants/rules.js';
import { stacks } from '#shared/constants/deck.js';
import { DEFAULT_CAMPAIGN_LABEL } from '#shared/constants/ui.js';
import {
  HERO_COSMETIC_DEFAULT,
  normalizeHeroCosmetics,
} from '#shared/constants/cosmetics.js';
import {
  ACHIEVEMENT_FILTER_IDS,
  ACHIEVEMENT_STATUSES,
  DEFAULT_ACHIEVEMENT_FILTER,
} from '#shared/constants/achievements.js';
import { heroes, statuses, season, terrains, tips } from './content/index.js';
import { backgrounds, DEFAULT_BACKGROUND_ID } from './content/backgrounds/index.js';
import { achievements } from './content/achievements/index.js';
import { playerProfile, profileTitles } from './content/profile/index.js';
import {
  achievementProgress,
  isAchievementVisible,
  profileStatsOf,
} from './achievements.js';
import {
  achievementImageUrl,
  heroImageUrl,
  shuffle,
  statusArtUrl,
  terrainTileUrl,
  backgroundImageUrl,
} from './utils.js';

export const buildConnections = nodes =>
  (nodes ?? []).reduce(
    (acc, node) => {
      for (const raw of node.neighbors ?? []) {
        const a = String(node.id);
        const b = String(raw);
        const key = a < b ? `${a}:${b}` : `${b}:${a}`;
        if (acc.seen.has(key)) continue;
        acc.seen.add(key);
        acc.list.push({ from: node.id, to: raw });
      }
      return acc;
    },
    { seen: new Set(), list: [] },
  ).list;

export const buildDeck = (cards = [], heroId = null) =>
  cards.flatMap(card =>
    Array.from({ length: card.quantity || 1 }, (_, i) => ({
      ...card,
      image: card.image ?? null,
      art: heroImageUrl(heroId, card.art),
      effects: structuredClone(card.effects ?? []),
      instanceId: `${card.id}_${i + 1}`,
    })),
  );

/** Hex-кадр бойца: у героя — `images.hex` пака (если сам боец не задал свой), у помощника — его `hex`. */
const hexFileOf = (pack, fighter) =>
  fighter.hex ?? (fighter.type === 'hero' ? pack.images?.hex ?? null : null);

const buildFighter = (fighter, index = 0, heroId = null) => {
  const { count, hp, ...rest } = fighter;
  const copies = count ?? 1;
  const id = copies > 1 ? `${fighter.id}_${index + 1}` : fighter.id;

  return {
    ...rest,
    id,
    group: fighter.type === 'assistant' ? fighter.id : null,
    copies: fighter.type === 'assistant' ? copies : 1,
    image: heroImageUrl(heroId, fighter.image),
    attackRange: fighter.attackRange ?? 1,
    size: fighter.size ?? 1,
    move: fighter.move ?? 0,
    startHp: hp,
    currentHp: hp,
    startPosition: null,
    currentPosition: null,
    active: false,
    canPassThroughEnemies: rules.canPassThroughEnemies,
  };
};

export const buildFighters = (pack, mapState, seatIndex) => {
  void mapState;
  void seatIndex;
  const heroId = pack.id ?? null;
  const heroList = pack.heroes ?? [];
  const heroUnits = heroList.map(hero => buildFighter(hero, 0, heroId));
  const assistants = (pack.assistants ?? []).flatMap(assistant => {
    const count = assistant.count || 1;
    return Array.from({ length: count }, (_, index) => buildFighter(assistant, index, heroId));
  });
  return [...heroUnits, ...assistants];
};

export const buildPlayer = (slot, pack, seatIndex, mapState, rng) => {
  const deck = shuffle(buildDeck(pack.cards ?? [], pack.id), rng);
  const hand = [];
  while (hand.length < rules.openingHand && deck.length) hand.push(deck.pop());

  return {
    id: slot.heroId,
    heroId: slot.heroId,
    order: slot.order,
    control: slot.control,
    name: String(slot.name ?? '').trim(),
    team: slot.team,
    color: pack.color ?? null,
    // лимит руки героя из пака (`limitHand`): обязательное поле, эффект может временно перебить его
    // через `player.handLimit` (`SET_HAND_LIMIT`)
    limitHand: Number(pack.limitHand),
    // лимит действий героя из пака (`limitActions`): столько действий в его ходу (`turn.actionsTotal`);
    // карты и способности могут временно изменить это число через `SET_ACTIONS`
    limitActions: Number(pack.limitActions),
    skill: pack.skill ?? null,
    placementReady: false,
    numberedHeroCommitted: false,
    fighters: buildFighters(pack, mapState, seatIndex),
    // Предметы, как помощники: на каждую копию свой объект со своим id и общей группой.
    // state — состояние копии (у катушек 'inactive' | 'active'), его задаёт сам пак.
    items: (pack.items ?? []).flatMap(item => {
      const copies = item.count ?? item.copies ?? 1;
      return Array.from({ length: copies }, (_, index) => ({
        ...item,
        id: copies > 1 ? `${item.id}_${index + 1}` : item.id,
        group: item.id,
        copies,
        state: item.state ?? 'inactive',
      }));
    }),
    deck: {
      visibility: structuredClone(stacks.find(s => s.name === 'deck').visibility),
      cards: deck,
    },
    hand: {
      visibility: structuredClone(stacks.find(s => s.name === 'hand').visibility),
      cards: hand,
    },
    discard: {
      visibility: structuredClone(stacks.find(s => s.name === 'discard').visibility),
      cards: [],
    },
    destroyed: {
      visibility: structuredClone(stacks.find(s => s.name === 'destroyed').visibility),
      cards: [],
    },
  };
};

/**
 * Порядок хода для командного режима: A, B, A, B — без двух игроков одной команды подряд.
 * players — слоты игроков (human/ai); heroId — выбранный герой контента (anubis, …).
 */
export const sortPlayersByTeam = players => {
  const sorted = [...players].sort((left, right) => left.order - right.order);
  const byTeam = new Map();
  for (const player of sorted) {
    const list = byTeam.get(player.team) ?? [];
    list.push({ ...player });
    byTeam.set(player.team, list);
  }

  const teamQueues = [...byTeam.entries()]
    .sort(([, left], [, right]) => left[0].order - right[0].order)
    .map(([, list]) => list);

  const interleaved = [];
  while (interleaved.length < sorted.length) {
    for (const queue of teamQueues) {
      if (queue.length) interleaved.push(queue.shift());
    }
  }

  return interleaved.map((player, index) => ({ ...player, order: index + 1 }));
};

/** Боец для карточки героя: числа, которые игрок видит на карточке, без служебных полей пака. */
const summaryFighter = (fighter, type, heroId, hexFile = null) => ({
  id: fighter.id,
  name: fighter.name ?? fighter.id,
  type,
  hp: Number(fighter.hp) || 0,
  move: Number(fighter.move) || 0,
  attackRange: Number(fighter.attackRange) || 1,
  count: type === 'assistant' ? Number(fighter.count) || 1 : 1,
  image: heroImageUrl(heroId, fighter.image),
  hexPortrait: heroImageUrl(heroId, hexFile),
});

/** Портрет героя: групповой кадр `images.hero`, а пока его нет — аватар героя, чтобы лобби не пустело. */
const portraitFile = pack =>
  pack.images?.hero ?? (pack.heroes ?? []).find(fighter => fighter.image)?.image ?? null;

/**
 * Варианты косметики героя: базовый вариант всегда первый, дополнительные объявляет пак в
 * `cosmetics` (`{ id, file, label }`). Наружу уходят уже готовые адреса картинок.
 */
const cosmeticList = (pack, entries, defaults = []) => {
  const list = [];
  const add = (id, file, label) => {
    const key = String(id ?? '').trim();
    if (!key || !file || list.some(option => option.id === key)) return;
    list.push({
      id: key,
      image: heroImageUrl(pack.id, file),
      label: String(label ?? key),
    });
  };
  for (const entry of defaults) add(entry?.id, entry?.file, entry?.label);
  for (const entry of entries ?? []) {
    add(entry?.id, entry?.file ?? entry?.image, entry?.label ?? entry?.name);
  }
  return list;
};

/** Косметика героя для вкладки «Настройки» и профиля: базовые аватар/рубашка + награды и магазин. */
export const heroCosmeticOptions = pack => {
  if (!pack) return { avatars: [], cardBacks: [], finishers: [] };
  const heroAvatar =
    pack.images?.hex ?? (pack.heroes ?? []).find(fighter => fighter.image)?.image ?? null;
  return {
    avatars: cosmeticList(pack, pack.cosmetics?.avatars, [
      { id: HERO_COSMETIC_DEFAULT, file: heroAvatar, label: 'Основной' },
    ]),
    cardBacks: cosmeticList(pack, pack.cosmetics?.cardBacks, [
      { id: HERO_COSMETIC_DEFAULT, file: pack.images?.back ?? null, label: 'Стандартная' },
    ]),
    finishers: cosmeticList(pack, pack.cosmetics?.finishers),
  };
};

/** Открытые герои профиля: пока владение не подключено, открыт весь пул контента. */
export const openedHeroIds = () => Object.keys(heroes);

/** Аватары открытых героев и их помощников для окна профиля: базовый и добавленные варианты героя + аватар каждого помощника. */
export const profileHeroAvatars = () =>
  openedHeroIds().flatMap(heroId => {
    const pack = heroes[heroId];
    const heroAvatars = heroCosmeticOptions(pack)
      .avatars.map(option => ({
        heroId,
        id: `${heroId}:${option.id}`,
        image: option.image,
        label: pack.name ?? heroId,
      }))
      .filter(avatar => avatar.image);
    const assistantAvatars = (pack.assistants ?? [])
      .map(fighter => ({
        heroId,
        id: `${heroId}:assistant:${fighter.id}`,
        image: fighter.image ? heroImageUrl(heroId, fighter.image) : null,
        label: fighter.name ?? fighter.id ?? pack.name ?? heroId,
      }))
      .filter(avatar => avatar.image);
    return [...heroAvatars, ...assistantAvatars];
  });

/** Выбранный в профиле аватар героя (косметика), с откатом на базовый. */
const selectedHeroAvatarImage = (profile, hero) => {
  const avatars = hero ? heroCosmeticOptions(hero).avatars : [];
  const wanted = String(profile?.heroCosmetics?.avatars?.[hero?.id] ?? HERO_COSMETIC_DEFAULT);
  return (
    avatars.find(option => option.id === wanted)?.image ??
    avatars.find(option => option.id === HERO_COSMETIC_DEFAULT)?.image ??
    avatars[0]?.image ??
    null
  );
};

/**
 * Карточка героя из `/api/content/heroes/{id}` (окно в партии, карточка на `/heroes`): только то, что
 * видит игрок — числа, умение, помощники, предметы и **тексты** карт. Правила карт (`rules`) наружу не
 * отдаём: движок и контент и так уезжают в браузер целиком, но карточке они не нужны, а путаницы
 * добавляют.
 */
export const buildHeroSummary = pack => {
  if (!pack) return null;
  const cards = (pack.cards ?? []).map(card => ({
    id: card.id,
    // заголовок карты: у контента это `title`, `name` оставлен для совместимости
    name: card.title ?? card.name ?? card.id,
    title: card.title ?? card.name ?? card.id,
    type: card.type ?? 'attack',
    // у эффекта значения нет — null, иначе лейбл карты покажет 0
    value: card.value == null ? null : Number(card.value) || 0,
    bonus: Number(card.bonus) || 0,
    text: card.text ?? '',
    quantity: Number(card.quantity) || 1,
    fighter: card.fighter ?? null,
    art: heroImageUrl(pack.id, card.art),
    // метки колоды: теги, земли и статусы заданы в карте явно (`cards.js`), ничего не выводим
    tags: (card.tags ?? []).map(String),
    terrains: (card.terrains ?? []).map(String),
    statuses: (card.statuses ?? []).map(String),
  }));

  return {
    id: pack.id,
    name: pack.name ?? pack.id,
    lore: pack.lore ?? '',
    color: pack.color ?? null,
    // лимит руки из пака: флажок карточки героя (`HeroFlag`), в партии эффект может его перебить
    limitHand: Number(pack.limitHand),
    // лимит действий из пака: базовое число флажка и `turn.actionsTotal` в начале хода героя
    limitActions: Number(pack.limitActions),
    // номер героя в сетке гексов страницы героев (порядок задаёт пак, `num` в его `index.js`);
    // у пака без номера — null, и сетка уводит такого героя в конец по алфавиту
    num: Number.isFinite(pack.num) ? pack.num : null,
    // Арт объявлен в паке (`images`), файлы лежат рядом с контентом; нет арта — страница и модалка
    // показывают аватар-заглушку в цвете героя.
    portrait: heroImageUrl(pack.id, portraitFile(pack)),
    // отдельный кадр для гекса: страница героев, ряд мест и фишка героя на доске (у Евы — кошачий аватар)
    hexPortrait: heroImageUrl(pack.id, pack.images?.hex ?? null),
    promo: heroImageUrl(pack.id, pack.images?.promo),
    cardBack: heroImageUrl(pack.id, pack.images?.back),
    /**
     * Арт настроения для окон итогов: `victory` — весёлый кадр героя-победителя, `defeat` — грустный
     * кадр выбывшего. Файлы объявляет сам пак (`images.victory` / `images.defeat`); пока их нет —
     * здесь null, и окно показывает обычный портрет. Маршрут арта отдаёт только объявленные файлы,
     * поэтому «файла нет» — это null, а не битая картинка.
     */
    art: {
      victory: heroImageUrl(pack.id, pack.images?.victory),
      defeat: heroImageUrl(pack.id, pack.images?.defeat),
    },
    // вкладка «Настройки»: доступные аватары/рубашки и пустой пока список финишеров
    cosmetics: heroCosmeticOptions(pack),
    terrainAffinity: pack.terrainAffinity ?? [],
    // теги колоды с человеческими названиями: `[{ id, name }]`, карты ссылаются на `id`
    tags: pack.tags ?? [],
    // вкладка «Тактика»: роль/стиль и ключевые приёмы героя (текст задаёт пак)
    tactics: pack.tactics ?? null,
    difficulty: Number(pack.difficulty) || null,
    skill: pack.skill ? { title: pack.skill.title ?? 'Умение', text: pack.skill.text ?? '' } : null,
    fighters: [
      ...(pack.heroes ?? []).map(fighter =>
        summaryFighter(fighter, 'hero', pack.id, hexFileOf(pack, fighter)),
      ),
      ...(pack.assistants ?? []).map(fighter =>
        summaryFighter(fighter, 'assistant', pack.id, hexFileOf(pack, fighter)),
      ),
    ],
    items: (pack.items ?? []).map(item => ({
      id: item.id,
      name: item.name ?? item.id,
      count: Number(item.count) || 1,
      // карточка героя показывает витринное состояние (`summaryState`), а не стартовое из партии:
      // у осколков Снежной королевы это «собраны», у пелены Анубиса состояние и так совпадает
      state: item.summaryState ?? item.state ?? null,
      // стартовое состояние копий в партии: по нему живой режим понимает, что уже «собрано»
      startState: item.state ?? null,
      kind: item.kind ?? 'icon',
      src: item.src ?? item.icon ?? null,
      color: item.color ?? null,
      display: item.display ?? null,
      states: item.states ?? null,
      description: item.description ?? '',
    })),
    statuses: (pack.statuses ?? []).map(String),
    cards,
    deckSize: cards.reduce((sum, card) => sum + card.quantity, 0),
  };
};

/**
 * Палитра земель для клиента (`/api/content/terrains`): имя, заливка и адрес плитки. Текстуры
 * клиент не хранит — URL плитки собирает сервер (`terrainTileUrl`), поэтому переезд картинок
 * в CDN не требует правок фронта. `tile` — только адрес кадра: доска кладёт его квадратом по клетке.
 */
export const buildTerrainPalette = () =>
  Object.fromEntries(
    Object.entries(terrains).map(([id, terrain]) => [
      id,
      {
        id: terrain.id,
        name: terrain.name,
        color: terrain.color,
        tile: { url: terrainTileUrl(terrain.tile.file) },
      },
    ]),
  );

/**
 * Вид статусов для клиента (`/api/content/statuses`). Правила статуса сюда не входят: их читает
 * движок из `shared/constants/statuses.js`.
 */
export const buildStatusPalette = () =>
  Object.fromEntries(
    Object.entries(statuses).map(([id, status]) => [
      id,
      {
        id: status.id,
        title: status.title,
        text: status.text,
        art: statusArtUrl(status.art),
        color: status.color,
      },
    ]),
  );

/**
 * Текущий сезон для клиента (`/api/content/season`): номер, название и описание. Подпись под меню
 * собирает клиент, а описание — текст сезонного экрана, который ещё не сделан.
 */
export const buildSeason = () => ({
  number: season.number,
  name: season.name,
  description: season.description ?? '',
});

/**
 * Советы лобби для клиента (`/api/content/tips`): `items` — строки в том порядке, в каком их листает
 * панель меню. Строки короткие: в панели строка не переносится.
 */
export const buildTips = () => ({ items: [...tips] });

/**
 * Фоны экрана партии для клиента (`/api/content/backgrounds`): `default` — фон, пока игрок ничего
 * не выбрал, `items` — плитки настроек. Адреса собирает сервер, поэтому переезд картинок в CDN
 * не требует правок фронта; `tone` — данные об ассете, по нему красятся обводки поля.
 */
export const buildBackgrounds = () => ({
  default: DEFAULT_BACKGROUND_ID,
  items: Object.values(backgrounds).map(background => ({
    id: background.id,
    title: background.title,
    tone: background.tone,
    url: backgroundImageUrl(background.file),
  })),
});

// Каталог достижений: условия, пороги, награды и зависимости — без прогресса игрока.
const catalogAchievement = achievement => {
  const target = Number(achievement.progress?.target) || 0;
  const requires = achievement.requires ? String(achievement.requires) : null;
  return {
    id: achievement.id,
    title: achievement.title,
    image: achievementImageUrl(achievement.image),
    description: achievement.description,
    counter: achievement.showCounter === true && target > 0 ? { target } : null,
    reward: achievement.reward
      ? {
          currency: Number(achievement.reward.currency) || 0,
          title: achievement.reward.title ?? null,
        }
      : null,
    requires,
  };
};

const profileAchievement = (achievement, stats, profile) => {
  const state = profile.achievements?.[achievement.id] ?? {};
  const completed = state.completed === true;
  const catalog = catalogAchievement(achievement);
  const { current, target } = achievementProgress(stats, achievement);

  return {
    ...catalog,
    counter: achievement.showCounter === true && target > 0 ? { current, target } : null,
    status: completed ? ACHIEVEMENT_STATUSES.completed : ACHIEVEMENT_STATUSES.incomplete,
    completedAt: completed && state.completedAt ? String(state.completedAt) : null,
  };
};

const visibleAchievements = (profile, catalog = achievements) =>
  catalog.filter(achievement => isAchievementVisible(profile, achievement));

const achievementCounts = items => {
  const completed = items.filter(item => item.status === ACHIEVEMENT_STATUSES.completed).length;
  return { total: items.length, completed, incomplete: items.length - completed };
};

const byCompletedAt = (left, right) =>
  (Date.parse(right.completedAt) || 0) - (Date.parse(left.completedAt) || 0);

export const buildAchievementCatalog = () => ({
  items: achievements.map(catalogAchievement),
});

// Каталог склеен со статусами, фильтр применён на сервере; скрытые зависимые не попадают
// ни в список, ни в счётчики. completedAt — дата, counter.current — накопленный прогресс.
export const buildProfileAchievements = (
  filter = DEFAULT_ACHIEVEMENT_FILTER,
  profile = playerProfile,
  catalog = achievements,
) => {
  if (!ACHIEVEMENT_FILTER_IDS.includes(filter)) {
    throw new Error(`неизвестный фильтр достижений: ${filter}`);
  }
  const stats = profileStatsOf(profile);
  const entries = visibleAchievements(profile, catalog).map(achievement =>
    profileAchievement(achievement, stats, profile),
  );
  const completed = entries
    .filter(item => item.status === ACHIEVEMENT_STATUSES.completed)
    .sort(byCompletedAt);
  const incomplete = entries.filter(
    item => item.status === ACHIEVEMENT_STATUSES.incomplete,
  );
  const items =
    filter === 'completed'
      ? completed
      : filter === 'incomplete'
        ? incomplete
        : [...completed, ...incomplete];
  return { filter, counts: achievementCounts(entries), items };
};

export const buildProfile = (profile = playerProfile) => {
  const stats = profileStatsOf(profile);
  const entries = visibleAchievements(profile).map(achievement =>
    profileAchievement(achievement, stats, profile),
  );
  const heroIds = openedHeroIds();
  const heroRows = Object.entries(profile.heroStats ?? {})
    .map(([id, row]) => ({
      id,
      matches: Math.max(0, Number(row?.matches) || 0),
      wins: Math.max(0, Number(row?.wins) || 0),
    }))
    .filter(row => row.matches > 0 && heroes[row.id])
    .sort(
      (left, right) =>
        right.matches - left.matches ||
        right.wins - left.wins ||
        left.id.localeCompare(right.id),
    );
  const favoriteRow = heroRows[0] ?? null;
  const favoriteId = favoriteRow?.id ?? 'dorothy';
  const favoriteHero = heroes[favoriteId] ?? null;
  const favoriteAvatarImage = selectedHeroAvatarImage(profile, favoriteHero);
  const titles = profileTitles(profile);
  const titleId = titles.some(title => title.id === profile.titleId)
    ? profile.titleId
    : String(titles[0]?.id ?? '');
  const campaignLabel =
    String(profile.campaign?.label ?? profile.campaign ?? '').trim() || DEFAULT_CAMPAIGN_LABEL;
  return {
    id: profile.id,
    name: profile.name,
    avatar: profile.avatar,
    email: profile.email,
    currency: Number(profile.currency) || 0,
    heroCosmetics: normalizeHeroCosmetics(profile.heroCosmetics),
    createdAt: profile.createdAt ?? null,
    titles,
    titleId,
    campaign: { label: campaignLabel },
    favoriteHero: favoriteHero
      ? {
          id: favoriteHero.id,
          name: favoriteHero.name,
          image: favoriteAvatarImage,
          matches: favoriteRow?.matches ?? 0,
          wins: favoriteRow?.wins ?? 0,
        }
      : null,
    heroStats: heroRows.map(row => {
      const hero = heroes[row.id];
      return {
        id: row.id,
        name: hero.name ?? row.id,
        image: selectedHeroAvatarImage(profile, hero),
        matches: row.matches,
        wins: row.wins,
      };
    }),
    heroes: {
      opened: heroIds.length,
      total: heroIds.length,
      openedIds: heroIds,
    },
    stats,
    achievements: achievementCounts(entries),
  };
};
