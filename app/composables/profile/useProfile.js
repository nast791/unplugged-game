import { API } from '~/composables/api/_map.js';
import {
  DEFAULT_CAMPAIGN_LABEL,
  DEFAULT_PROFILE_AVATAR,
  DEFAULT_PROFILE_TITLE,
  PROFILE_AVATAR_ICONS,
} from '#shared/constants/ui.js';
import {
  HERO_COSMETIC_CATEGORIES,
  emptyHeroCosmetics,
  mergeHeroCosmetics,
  normalizeHeroCosmetics,
} from '#shared/constants/cosmetics.js';

const STORAGE_KEY = 'unplugged.profile.v1';

export const DEFAULT_NICK = 'Игрок';

export const profileNick = profile => String(profile?.nick ?? '').trim() || DEFAULT_NICK;

const isImageAvatar = value => /^(?:\/|https?:\/\/)/i.test(String(value ?? ''));

export const profileAvatarImage = profile => {
  const avatar = String(profile?.avatar ?? '').trim();
  if (!avatar) return DEFAULT_PROFILE_AVATAR;
  return isImageAvatar(avatar) ? avatar : '';
};

export const profileAvatarIcon = profile => {
  const avatar = String(profile?.avatar ?? '').trim();
  return profileAvatarImage(profile) ? PROFILE_AVATAR_ICONS[0] : avatar || PROFILE_AVATAR_ICONS[0];
};

export const profileTitleLabel = profile => {
  const titles = Array.isArray(profile?.titles) ? profile.titles : [];
  const selected =
    titles.find(title => String(title.id) === String(profile?.titleId)) ?? titles[0];
  return String(selected?.title ?? '').trim() || DEFAULT_PROFILE_TITLE;
};

const emptyProfile = () => ({
  nick: '',
  avatar: '',
  email: '',
  titles: [],
  titleId: '',
  currency: 0,
  heroCosmetics: emptyHeroCosmetics(),
  favoriteHero: null,
  heroes: { opened: 0, total: 0, openedIds: [] },
  stats: {},
  heroStats: [],
  achievements: { total: 0, completed: 0, incomplete: 0 },
  campaign: null,
  createdAt: null,
});

export const profileFromServer = data => ({
  nick: String(data?.name ?? '').trim(),
  avatar: String(data?.avatar ?? '').trim(),
  email: String(data?.email ?? ''),
  titles: Array.isArray(data?.titles) ? data.titles : [],
  titleId: String(data?.titleId ?? ''),
  currency: Number(data?.currency) || 0,
  heroCosmetics: normalizeHeroCosmetics(data?.heroCosmetics),
  favoriteHero: data?.favoriteHero
    ? {
        id: String(data.favoriteHero.id ?? ''),
        name: String(data.favoriteHero.name ?? ''),
        image: String(data.favoriteHero.image ?? ''),
        matches: Math.max(0, Number(data.favoriteHero.matches) || 0),
        wins: Math.max(0, Number(data.favoriteHero.wins) || 0),
      }
    : null,
  heroes: {
    opened: Math.max(0, Number(data?.heroes?.opened) || 0),
    total: Math.max(0, Number(data?.heroes?.total) || 0),
    openedIds: Array.isArray(data?.heroes?.openedIds)
      ? data.heroes.openedIds.map(id => String(id))
      : [],
  },
  stats: data?.stats && typeof data.stats === 'object' ? { ...data.stats } : {},
  heroStats: Array.isArray(data?.heroStats)
    ? data.heroStats
        .map(row => ({
          id: String(row?.id ?? ''),
          name: String(row?.name ?? ''),
          image: String(row?.image ?? ''),
          matches: Math.max(0, Number(row?.matches) || 0),
          wins: Math.max(0, Number(row?.wins) || 0),
        }))
        .filter(row => row.id)
    : [],
  achievements: {
    total: Math.max(0, Number(data?.achievements?.total) || 0),
    completed: Math.max(0, Number(data?.achievements?.completed) || 0),
    incomplete: Math.max(0, Number(data?.achievements?.incomplete) || 0),
  },
  campaign: {
    label: String(data?.campaign?.label ?? '').trim() || DEFAULT_CAMPAIGN_LABEL,
  },
  createdAt: data?.createdAt ?? null,
});

export const useProfile = () => {
  const profile = useState('profile', () => null);
  const synced = useState('profile:synced', () => false);
  const loaded = useState('profile:loaded', () => false);

  const persist = () => {
    if (typeof localStorage === 'undefined' || !profile.value) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile.value));
    } catch {}
  };

  const applyServer = data => {
    const current = profile.value ?? emptyProfile();
    profile.value = {
      ...current,
      ...profileFromServer(data),
      createdAt: data?.createdAt ?? current.createdAt ?? new Date().toISOString(),
    };
  };

  const readStored = () => {
    let stored = null;
    try {
      const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY);
      stored = raw ? JSON.parse(raw) : null;
    } catch {
      stored = null;
    }
    profile.value = {
      ...emptyProfile(),
      ...(stored ?? {}),
      heroCosmetics: normalizeHeroCosmetics(stored?.heroCosmetics),
      createdAt: stored?.createdAt ?? new Date().toISOString(),
    };
    if (!stored) persist();
  };

  const refresh = async (force = false) => {
    if (!import.meta.client || (synced.value && !force)) return profile.value;
    synced.value = true;
    try {
      const data = await $fetch(API.profile.route);
      applyServer(data);
      persist();
    } catch {
      synced.value = false;
    } finally {
      loaded.value = true;
    }
    return profile.value;
  };

  const load = async () => {
    if (!profile.value) readStored();
    await refresh();
    return profile.value;
  };

  const reload = () => refresh(true);

  const nick = computed(() => profileNick(profile.value));
  const currency = computed(() => Number(profile.value?.currency) || 0);
  const avatar = computed(() => String(profile.value?.avatar ?? '').trim());
  const avatarImage = computed(() => profileAvatarImage(profile.value));
  const avatarIcon = computed(() => profileAvatarIcon(profile.value));
  const hasNickname = computed(() => Boolean(profile.value?.nick?.trim()));

  const saveProfile = async values => {
    const body = {};
    if (values?.name !== undefined) {
      const name = String(values.name ?? '').trim().slice(0, 24);
      if (!name) throw new Error('Введите никнейм');
      body.name = name;
    }
    if (values?.avatar !== undefined) {
      const nextAvatar = String(values.avatar ?? '').trim();
      if (nextAvatar) body.avatar = nextAvatar;
    }
    if (values?.titleId !== undefined) {
      const nextTitleId = String(values.titleId ?? '').trim();
      if (nextTitleId) body.titleId = nextTitleId;
    }
    if (!Object.keys(body).length) return profile.value;

    const data = await $fetch(API.profile.route, {
      method: 'PUT',
      body,
    });
    applyServer(data);
    synced.value = true;
    persist();
    return profile.value;
  };

  /** Выбор аватара/рубашки героя: сразу показываем локально, профиль сохраняем на сервере. */
  const saveHeroCosmetic = async ({ heroId, category, optionId }) => {
    if (!HERO_COSMETIC_CATEGORIES.includes(category)) {
      throw new Error(`неизвестный раздел настроек героя: ${category}`);
    }
    const key = String(heroId ?? '');
    const id = String(optionId ?? '');
    if (!key || !id) return profile.value;

    const previous = profile.value;
    profile.value = {
      ...(previous ?? emptyProfile()),
      heroCosmetics: mergeHeroCosmetics(previous?.heroCosmetics, {
        [category]: { [key]: id },
      }),
    };
    persist();
    try {
      await $fetch(API.profile.route, {
        method: 'PUT',
        body: { heroCosmetics: { [category]: { [key]: id } } },
      });
      synced.value = true;
    } catch (error) {
      const stillSelected =
        String(profile.value?.heroCosmetics?.[category]?.[key] ?? '') === id;
      if (stillSelected) {
        profile.value = previous;
        persist();
      }
      throw error;
    }
    return profile.value;
  };

  return {
    profile,
    nick,
    currency,
    avatar,
    avatarImage,
    avatarIcon,
    hasNickname,
    loaded,
    load,
    reload,
    saveProfile,
    saveHeroCosmetic,
  };
};
