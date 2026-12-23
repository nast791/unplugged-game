import { API } from '~/composables/api/_map.js';

const STORAGE_KEY = 'unplugged.profile.v1';

export const DEFAULT_NICK = 'Игрок';

const emptyProfile = () => ({
  nick: '',
  avatar: '',
  email: '',
  titles: [],
  currency: 0,
  createdAt: null,
});

const fromServer = data => ({
  nick: String(data?.name ?? '').trim(),
  avatar: String(data?.avatar ?? '').trim(),
  email: String(data?.email ?? ''),
  titles: Array.isArray(data?.titles) ? data.titles : [],
  currency: Number(data?.currency) || 0,
  createdAt: data?.createdAt ?? null,
});

export const useProfile = () => {
  const profile = useState('profile', () => null);
  const synced = useState('profile:synced', () => false);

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
      ...fromServer(data),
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
      createdAt: stored?.createdAt ?? new Date().toISOString(),
    };
    if (!stored) persist();
  };

  const refresh = async () => {
    if (!import.meta.client || synced.value) return profile.value;
    synced.value = true;
    try {
      const data = await $fetch(API.profile.route);
      applyServer(data);
      persist();
    } catch {
      synced.value = false;
    }
    return profile.value;
  };

  const load = async () => {
    if (!profile.value) readStored();
    await refresh();
    return profile.value;
  };

  const nick = computed(() => profile.value?.nick?.trim() || DEFAULT_NICK);
  const currency = computed(() => Number(profile.value?.currency) || 0);
  const avatar = computed(() => profile.value?.avatar || '');

  const saveProfile = async values => {
    const name = String(values?.name ?? '').trim().slice(0, 24) || DEFAULT_NICK;
    const nextAvatar = String(values?.avatar ?? '').trim() || avatar.value;
    const data = await $fetch(API.profile.route, {
      method: 'PUT',
      body: { name, avatar: nextAvatar },
    });
    applyServer(data);
    synced.value = true;
    persist();
    return profile.value;
  };

  return {
    profile,
    nick,
    currency,
    avatar,
    load,
    saveProfile,
  };
};
