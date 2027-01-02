import { ref } from 'vue';

export const GAME_LOG_TABS = [
  { id: 'all', label: 'Все' },
  { id: 'move', label: 'Перемещения' },
  { id: 'battle', label: 'Битва' },
  { id: 'effect', label: 'Эффекты' },
];

export const GAME_LOG_KEY_EVENTS = {
  kill: { label: 'Первая смерть', icon: 'lucide:skull', tone: 'text-brick' },
  heal: { label: 'Первое лечение', icon: 'lucide:heart-plus', tone: 'text-info' },
  status: { label: 'Первый наложенный статус', icon: 'lucide:sparkles', tone: 'text-gold-light' },
  battle: { label: 'Первый бой', icon: 'lucide:swords', tone: 'text-gold-light' },
  revive: { label: 'Первое воскрешение', icon: 'lucide:rotate-ccw', tone: 'text-success' },
};

const open = ref(false);
const tab = ref('all');

export const toggleGameLog = () => {
  open.value = !open.value;
};

const entryPlayers = entry => {
  const ids =
    Array.isArray(entry?.playerIds) && entry.playerIds.length
      ? entry.playerIds
      : entry?.playerId != null
        ? [entry.playerId]
        : [];
  return ids.map(String);
};

const matchesPlayers = (entry, selected) => {
  if (!selected.size) return true;
  return entryPlayers(entry).some(id => selected.has(id));
};

const selectedSet = playerIds => new Set((playerIds ?? []).map(String));

export const filterGameLog = (entries, activeTab, playerIds = []) => {
  const selected = selectedSet(playerIds);
  if ((!activeTab || activeTab === 'all') && !selected.size) return entries ?? [];
  const visible = [];
  let round = null;
  let turn = null;
  let roundShown = false;
  let turnShown = false;
  for (const entry of entries ?? []) {
    if (entry.kind === 'round') {
      round = entry;
      turn = null;
      roundShown = false;
      turnShown = false;
      continue;
    }
    if (entry.kind === 'turn') {
      turn = entry;
      turnShown = false;
      continue;
    }
    if (activeTab && activeTab !== 'all' && entry.kind !== activeTab) continue;
    if (!matchesPlayers(entry, selected)) continue;
    if (round && !roundShown) {
      visible.push(round);
      roundShown = true;
    }
    if (turn && !turnShown) {
      visible.push(turn);
      turnShown = true;
    }
    visible.push(entry);
  }
  return visible;
};

export const gameLogRounds = (entries, { tab: activeTab = 'all', playerIds = [] } = {}) => {
  const selected = selectedSet(playerIds);
  const groups = [];
  let current = null;
  let round = null;
  let turn = null;
  let turnShown = false;
  for (const entry of entries ?? []) {
    if (entry.kind === 'round') {
      round = entry;
      current = null;
      turn = null;
      turnShown = false;
      continue;
    }
    if (entry.kind === 'turn') {
      turn = entry;
      turnShown = false;
      continue;
    }
    if (activeTab && activeTab !== 'all' && entry.kind !== activeTab) continue;
    if (!matchesPlayers(entry, selected)) continue;
    if (!current) {
      current = { round, entries: [] };
      groups.push(current);
    }
    if (turn && !turnShown) {
      current.entries.push(turn);
      turnShown = true;
    }
    current.entries.push(entry);
  }
  return groups;
};

export const useGameLog = () => ({
  open,
  tab,
  tabs: GAME_LOG_TABS,
  toggleGameLog,
});

export default useGameLog;
