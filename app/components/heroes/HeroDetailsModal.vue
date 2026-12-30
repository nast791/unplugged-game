<template>
  <AModal
    name="heroDetails"
    :title="heroName"
    :close-btn="false"
    :ui="{
      modal_content:
        'w-auto max-w-none max-h-none overflow-visible border-0 bg-transparent p-0 shadow-none',
      modal_header: 'block p-0',
    }"
  >
    <template #header>
      <div
        class="hero-card-scale hero-card-modal-w hero-card-h text-ink rounded-6 bg-gradient-to-br from-info/25 via-white/10 to-pink/25 p-2 shadow-2xl"
      >
        <div class="bg-app/55 flex h-full min-h-0 flex-col overflow-hidden rounded-5 backdrop-blur-16">
          <HeroCardContent v-if="card" :hero="card" live :show-lock="false">
            <template #actions>
              <AClose :label="`Закрыть карточку героя: ${heroName}`" @click="close" />
            </template>
          </HeroCardContent>

          <ALoader v-else-if="pending" class="h-full" />

          <p v-else class="text-16 text-brick p-24">
            Карточка героя не загрузилась — партия идёт дальше, попробуйте открыть ещё раз.
          </p>
        </div>
      </div>
    </template>
  </AModal>
</template>

<script setup>
// Окно героя в партии: та же карточка, что на странице героев, но с живыми числами места.
import AClose from '~/components/atoms/AClose.vue';
import ALoader from '~/components/atoms/ALoader.vue';
import AModal from '~/components/atoms/AModal.vue';
import HeroCardContent from '~/components/heroes/HeroCardContent.vue';
import { useHeroPacks, useHeroQuery } from '~/composables/api/heroes.js';
import { useGameView } from '~/composables/game/useGameView.js';
import { heroCardModel, heroViewFromPack } from '~/composables/heroes/useHeroCardModel.js';
import { closeModal, useModalPayload } from '~/composables/ui/useModal.js';

// пейлоад — id места (= id героя): `GameHeroList` открывает окно по клику на гекс
const heroId = useModalPayload('heroDetails');

// сводка пака грузится только когда окно открыто: закрытое окно в партии никуда не ходит
const { data: hero, isPending: pending } = useHeroQuery(() => String(heroId.value ?? ''));
const { heroPack, load: loadHeroPacks } = useHeroPacks();
loadHeroPacks();

const { view } = useGameView();
const player = computed(
  () =>
    (view.value?.players ?? []).find(entry => String(entry.id) === String(heroId.value)) ?? null,
);

// живой режим включается только когда место уже в проекции: до этого карточка не должна
// показывать героя павшим
const card = computed(() => {
  const model = heroCardModel(heroViewFromPack(hero.value), {
    live: player.value,
    actionsTotal: view.value?.actionsTotal,
  });
  if (!model) return model;
  const pack = heroPack(String(heroId.value ?? ''));
  return {
    ...model,
    cardBack: pack?.cardBack ?? model.cardBack,
    cosmetics: model.cosmetics ?? pack?.cosmetics ?? {},
  };
});
const heroName = computed(() => card.value?.name || String(heroId.value ?? ''));

const close = () => closeModal('heroDetails');
</script>
