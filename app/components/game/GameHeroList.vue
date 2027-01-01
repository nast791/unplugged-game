<template>
  <section class="pointer-events-none absolute bottom-14 left-14 z-20 flex items-end gap-10">
    <div
      v-for="player in ordered"
      :key="player.id"
      class="pointer-events-auto relative"
      :data-hero-player="player.id"
    >
      <PilesPanel
        class="absolute -top-50 left-1/2 -translate-x-1/2"
        :player="player"
        :battle-role="battleRoleOf(player)"
        @open="openPile(player, $event)"
      />

      <GameHeroHex
        class="relative z-20"
        :portrait="portraitOf(player)"
        :name="heroOf(player)?.name"
        :color="player.color"
        :hp="hpOf(player)"
        :hp-percent="hexHpPercent(player)"
        :item="hexItem(player)"
        :action-left="hexActionPair(player)?.left"
        :action-total="hexActionPair(player)?.total"
        :active="isCurrent(player)"
        :dead="isDead(heroOf(player))"
        :control="player.control"
        :team-color="teamColorOf(player)"
        :battle-role="battleRoleOf(player)"
        :owner="hexOwner(player)"
        :label="hexLabel(player)"
        @click="openHero(player)"
        @owner-click="openSeatProfile(player)"
      />
    </div>
  </section>
</template>

<script setup>
// Панель гексов героев
import GameHeroHex from '~/components/game/GameHeroHex.vue';
import PilesPanel from '~/components/game/PilesPanel.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import {
  hpLabel,
  hpPercent,
  itemSummaryText,
  playerLabel,
} from '~/composables/game/useGameHelpers.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { effectRevealShown } from '~/composables/game/useEffectReveal.js';
import { useHeroPacks } from '~/composables/api/heroes.js';
import { openModal } from '~/composables/ui/useModal.js';

const { players, currentPlayerId, actionsLeft, actionsTotal, battleRoles, effectReveal } =
  useGameSession();
const revealOpen = effectRevealShown();

const { load, heroPack } = useHeroPacks();

load();

const heroOf = player =>
  [...(player?.fighters ?? []), ...(player?.lost ?? [])].find(fighter => fighter.type === 'hero') ??
  null;

const isDead = fighter => Number(fighter?.currentHp ?? 0) <= 0;

const portraitOf = player => {
  const pack = heroPack(player.id);
  // отдельный кадр гекса (у Евы — кошачий аватар) важнее фишки: он только для гексов
  if (pack?.hexPortrait) return String(pack.hexPortrait);

  const fromView = heroOf(player)?.image;
  if (fromView) return String(fromView);
  const fromPack = (pack?.fighters ?? []).find(fighter => fighter.type === 'hero')?.image;
  return String(fromPack || pack?.portrait || '');
};

// Пока карта эффекта на экране, активный гекс не перескакивает на следующего: ход ещё не передан.
const shownCurrentId = computed(() =>
  revealOpen.value
    ? String(effectReveal?.value?.playerId ?? currentPlayerId.value ?? '')
    : String(currentPlayerId.value ?? ''),
);

const isCurrent = player =>
  shownCurrentId.value !== '' && String(player?.id) === String(shownCurrentId.value);

const battleRoleOf = player => {
  const id = String(player?.id ?? '');
  if (!id) return '';
  if (String(battleRoles?.value?.attackerPlayerId ?? '') === id) return 'attacker';
  if (String(battleRoles?.value?.defenderPlayerId ?? '') === id) return 'defender';
  return '';
};

/**
 * Цвет команды в партии — цвет её первого по порядку хода героя (тот же, что в лобби).
 * В FFA команды у всех разные, поэтому карта пустая и точки у гексов нет.
 */
const teamColors = computed(() => {
  const list = [...players.value].sort(
    (left, right) => Number(left?.order ?? 0) - Number(right?.order ?? 0),
  );
  const teams = new Map();
  for (const player of list) {
    const team = player?.team == null ? null : String(player.team);
    if (team != null && !teams.has(team)) teams.set(team, player?.color ?? '');
  }
  const withTeam = list.filter(player => player?.team != null).length;
  const teamPlay = withTeam === list.length && teams.size > 0 && teams.size < list.length;
  return teamPlay ? teams : new Map();
});

const teamColorOf = player => {
  const team = player?.team == null ? null : String(player.team);
  return team == null ? '' : (teamColors.value.get(team) ?? '');
};

// Ход переходит по кругу мест, поэтому активный герой всегда встаёт первым, а остальные
// сдвигаются на одно место: ряд не перескакивает с места на место. Очередь начинается справа,
// поэтому ряд развёрнут — активный герой крайний справа, следующие уходят влево.
const ordered = computed(() => {
  const list = [...players.value].sort(
    (left, right) => Number(left?.order ?? 0) - Number(right?.order ?? 0),
  );
  const at = list.findIndex(player => isCurrent(player));
  const queue = at > 0 ? [...list.slice(at), ...list.slice(0, at)] : list;

  return [...queue].reverse();
});

const hpOf = player => {
  const hero = heroOf(player);
  return hero ? Number(hero.currentHp ?? 0) : null;
};

const hexHpPercent = player => {
  const hero = heroOf(player);
  return hero ? hpPercent(hero) : null;
};

const hexOwner = player => {
  if (String(player?.control ?? '') === 'ai') return 'бот';
  const seat = String(player?.name ?? '').trim();
  const heroName = String(heroOf(player)?.name ?? '');
  return seat && seat !== heroName ? seat : '';
};

const hexLabel = player => {
  const heroName = heroOf(player)?.name || playerLabel(player);
  const owner = hexOwner(player);
  return TOOLTIPS.rail.heroHex({
    name: owner ? `${heroName} (${owner})` : heroName,
    hp: hpLabel(heroOf(player)),
  });
};

const hexActionPair = player => {
  const total = Number(actionsTotal.value ?? 0);
  if (!isCurrent(player) || total <= 0) return null;
  const left = Math.max(0, Number(actionsLeft.value ?? 0));
  return { left: Math.min(total, left), total };
};

const hexItem = player => itemSummaryText(player?.items ?? []);

const openPile = (player, key) => {
  openModal(key, { playerId: String(player.id) });
};

const openHero = player => openModal('heroDetails', String(player.id));

const openSeatProfile = player => {
  const hero = heroOf(player);
  openModal('profile', {
    seat: {
      playerId: String(player?.id ?? ''),
      control: String(player?.control ?? ''),
      hero: hero
        ? {
            id: String(player?.heroId ?? player?.id ?? ''),
            name: String(hero.name ?? ''),
            image: portraitOf(player),
          }
        : null,
    },
  });
};
</script>
