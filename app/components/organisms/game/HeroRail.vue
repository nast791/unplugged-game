<template>
  <section class="pointer-events-none absolute bottom-14 left-14 z-20 flex items-end gap-10">
    <div v-for="player in ordered" :key="player.id" class="pointer-events-auto relative">
      <PilesPanel
        class="absolute -top-50 left-1/2 -translate-x-1/2"
        :player="player"
        @open="openPile(player, $event)"
      />

      <HeroHex
        class="relative z-20"
        :portrait="portraitOf(player)"
        :name="heroOf(player)?.name"
        :color="player.color"
        :hp="hpOf(player)"
        :actions="hexActions(player)"
        :action-left="hexActionPair(player)?.left"
        :action-total="hexActionPair(player)?.total"
        :active="isCurrent(player)"
        :dead="isDead(heroOf(player))"
        :group-color="groupColorOf(player)"
        :label="hexLabel(player)"
        :effects="effectsOf(player)"
        @click="openHero(player)"
      />
    </div>
  </section>
</template>

<script setup>
import HeroHex from '~/components/molecules/game/heroes/HeroHex.vue';
import { SEAT_GROUP_COLORS } from '#shared/constants/tuning.js';
import { persistentEffectsOf } from '#shared/constants/effects.js';
import PilesPanel from '~/components/molecules/game/heroes/PilesPanel.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import {
  hpLabel,
  playerLabel,
  seatOwnerOf,
  seatGroupColors,
} from '~/composables/game/useGameHelpers.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { useHeroPacks } from '~/composables/api/heroes.js';
import { openModal } from '~/composables/ui/useModal.js';

const { players, currentPlayerId, actionsLeft, actionsTotal } = useGameSession();

const { load, heroPack } = useHeroPacks();

load();

const heroOf = player =>
  [...(player?.fighters ?? []), ...(player?.lost ?? [])].find(fighter => fighter.type === 'hero') ??
  null;

const isDead = fighter => Number(fighter?.currentHp ?? 0) <= 0;

// Постоянный эффект на героя (сниженный лимит руки, включённое умение): круг у гекса рисуется только
// у того, на кого эффект действует, и только пока он действует (`shared/constants/effects.js`)
const effectsOf = player => persistentEffectsOf(player);

const portraitOf = player => {
  const pack = heroPack(player.id);
  // отдельный кадр гекса (у Евы — кошачий аватар) важнее фишки: он только для гексов
  if (pack?.hexPortrait) return String(pack.hexPortrait);

  const fromView = heroOf(player)?.image;
  if (fromView) return String(fromView);
  const fromPack = (pack?.fighters ?? []).find(fighter => fighter.type === 'hero')?.image;
  return String(fromPack || pack?.portrait || '');
};

const isCurrent = player =>
  currentPlayerId.value != null && String(player?.id) === String(currentPlayerId.value);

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

// Цвет группы — подсветка нижней грани гекса: места одного аккаунта красятся одним цветом, каждый новый
// владелец (другой аккаунт или компьютер) берёт следующий по порядку (`seatGroupColors`, `tuning.js`)
const groupColors = computed(() => seatGroupColors(players.value));

const groupColorOf = player => groupColors.value.get(seatOwnerOf(player)) ?? SEAT_GROUP_COLORS[0];

const hexLabel = player =>
  TOOLTIPS.rail.heroHex({
    name: heroOf(player)?.name || playerLabel(player),
    hp: hpLabel(heroOf(player)),
  });

const hexActionPair = player => {
  const total = Number(actionsTotal.value ?? 0);
  if (!isCurrent(player) || total <= 0) return null;
  const left = Math.max(0, Number(actionsLeft.value ?? 0));
  return { left: Math.min(total, left), total };
};

const hexActions = player => {
  const pair = hexActionPair(player);
  return pair ? TOOLTIPS.rail.heroActions({ left: pair.left, total: pair.total }) : '';
};

const openPile = (player, key) => {
  openModal(key, { playerId: String(player.id) });
};

const openHero = player => openModal('heroDetails', String(player.id));
</script>
