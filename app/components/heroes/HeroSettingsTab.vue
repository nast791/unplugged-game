<template>
  <div class="flex flex-col gap-20" data-hero-settings :style="colorStyle">
    <section :class="panel.panel_frame">
      <div :class="[panel.panel_body, 'flex flex-col gap-16 p-16']">
        <div class="flex items-center gap-10">
          <h3 class="text-20 text-ink font-medium">Аватары</h3>
          <AHelp :text="TOOLTIPS.heroSettings.avatars()" label="Подсказка: аватары героя" />
        </div>

        <div class="flex flex-wrap items-start gap-16">
          <div
            v-for="option in avatarOptions"
            :key="option.id"
            class="relative"
            :data-hero-avatar="option.id"
          >
            <GameHeroHex
              :portrait="option.image || ''"
              :name="heroName"
              :color="selectedAvatarId === option.id ? heroColor : ''"
              :hp="null"
              :silent="true"
              :label="`Выбрать аватар: ${option.label || option.id}`"
              @click="pickAvatar(option.id)"
            />

            <span
              v-if="selectedAvatarId === option.id"
              class="pointer-events-none absolute right-0 bottom-0 z-10 flex size-34 items-center justify-center rounded-full border-2 border-app/80 bg-app/85 shadow-[0_2px_6px_rgba(0,0,0,0.5)]"
              aria-hidden="true"
            >
              <Icon name="lucide:check" class="size-22! text-[var(--hero-color)]" />
            </span>
          </div>
        </div>
      </div>
    </section>

    <section :class="panel.panel_frame">
      <div :class="[panel.panel_body, 'flex flex-col gap-16 p-16']">
        <h3 class="text-20 text-ink font-medium">Рубашки карт</h3>

        <div class="flex flex-wrap items-start gap-24">
          <button
            v-for="option in cardBackOptions"
            :key="option.id"
            type="button"
            class="relative block h-300 w-200 shrink-0 rounded-8"
            :data-hero-card-back="option.id"
            :aria-label="`Выбрать рубашку карт: ${option.label || option.id}`"
            :aria-pressed="selectedCardBackId === option.id"
            @click="pickCardBack(option.id)"
          >
            <APicture
              v-if="option.image"
              :src="option.image"
              provider="none"
              alt=""
              class="size-full rounded-6"
            />
            <span
              v-else
              class="block size-full rounded-6"
              :style="{ background: heroColor || 'var(--color-line)' }"
            />

            <span
              v-if="selectedCardBackId === option.id"
              class="pointer-events-none absolute right-0 bottom-0 z-10 flex size-34 items-center justify-center rounded-full border-2 border-app/80 bg-app/85 shadow-[0_2px_6px_rgba(0,0,0,0.5)]"
              aria-hidden="true"
            >
              <Icon name="lucide:check" class="size-22! text-[var(--hero-color)]" />
            </span>
          </button>
        </div>
      </div>
    </section>

  </div>
</template>

<script setup>
// Вкладка «Настройки» карточки героя: выбор аватара и рубашки карт, финишеры появятся позже
import AHelp from '~/components/atoms/AHelp.vue';
import APicture from '~/components/atoms/APicture.vue';
import GameHeroHex from '~/components/game/GameHeroHex.vue';
import { HERO_COSMETIC_DEFAULT } from '#shared/constants/cosmetics.js';
import { TOOLTIPS } from '~/constants/tooltips.js';
import {
  resolveCosmeticOption,
  useHeroCosmetics,
} from '~/composables/heroes/useHeroCosmetics.js';
import { useUI } from '~/composables/ui/useUI';

const props = defineProps({
  /** Модель карточки героя (`heroCardModel`): id, имя, цвет и доступная косметика. */
  hero: { type: Object, required: true },
});

const { styles: panel } = useUI('heroPanel');
const { load, selectedId, choose } = useHeroCosmetics();

const heroName = computed(() => String(props.hero?.name ?? ''));
const heroColor = computed(() => String(props.hero?.color ?? ''));
const colorStyle = computed(() => ({
  '--hero-color': heroColor.value || 'var(--color-line)',
}));

const avatarOptions = computed(() => {
  const options = props.hero?.cosmetics?.avatars;
  if (Array.isArray(options) && options.length) return options;
  const image = props.hero?.hexPortrait || props.hero?.portrait || '';
  return image
    ? [{ id: HERO_COSMETIC_DEFAULT, image, label: 'Основной' }]
    : [];
});

const cardBackOptions = computed(() => {
  const options = props.hero?.cosmetics?.cardBacks;
  if (Array.isArray(options) && options.length) return options;
  const image = props.hero?.cardBack || '';
  return image ? [{ id: HERO_COSMETIC_DEFAULT, image, label: 'Стандартная' }] : [];
});

const selectedAvatarId = computed(
  () =>
    resolveCosmeticOption(avatarOptions.value, selectedId(props.hero.id, 'avatars'))?.id ?? '',
);

const selectedCardBackId = computed(
  () =>
    resolveCosmeticOption(cardBackOptions.value, selectedId(props.hero.id, 'cardBacks'))?.id ?? '',
);

const pick = (category, optionId) => {
  if (!optionId || String(optionId) === selectedId(props.hero.id, category)) return;
  void choose(props.hero.id, category, optionId).catch(() => {});
};

const pickAvatar = optionId => pick('avatars', optionId);
const pickCardBack = optionId => pick('cardBacks', optionId);

onMounted(() => {
  void load();
});
</script>
