<template>
  <div
    class="pointer-events-none relative h-150 w-173 shrink-0"
    :style="{ '--hero-color': props.color || 'var(--color-line)' }"
  >
    <div class="absolute inset-0" :style="hexFilter">
      <ATooltip :disabled="!name || props.silent" side="top" :side-offset="36">
        <button
          type="button"
          class="hex-side-clip pointer-events-auto absolute inset-0 block"
          :aria-label="props.label || name"
          @click="emit('click', $event)"
        >
          <AHexagon class="size-full" :ui="skin">
            <APicture
              v-if="portrait"
              :src="portrait"
              provider="none"
              :alt="name"
              :ui="pictureUi"
              :style="pictureStyle"
              :class="['size-full', props.dead && 'grayscale']"
            />

            <span
              v-else
              class="flex size-full items-center justify-center"
              :style="{ background: initialsTint }"
            >
              <span
                class="text-24 leading-none font-semibold tracking-[0.04em] text-[var(--hero-color)]"
                :class="props.dead && 'opacity-40'"
                >{{ initials }}</span
              >
            </span>
          </AHexagon>

          <span
            v-if="props.groupColor"
            class="pointer-events-none absolute bottom-0 left-[25%] z-10 h-5 w-1/2"
            :style="{ background: props.groupColor }"
            data-seat-group
            aria-hidden="true"
          />
        </button>

        <template #content>
          <span class="flex flex-col items-center gap-2">
            <span class="text-14 leading-none font-semibold tracking-[0.08em] uppercase">{{
              name
            }}</span>

            <span v-if="props.actions" class="text-12 text-dim leading-none">{{
              props.actions
            }}</span>
          </span>
        </template>
      </ATooltip>
    </div>

    <span
      v-if="props.active && props.actionTotal"
      class="pointer-events-none absolute -bottom-6 -left-2 flex size-46 items-center justify-center"
      data-action-badge
      aria-hidden="true"
    >
      <APicture
        :src="ACTION_ART"
        provider="none"
        preset="heroArt"
        alt=""
        class="size-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.55)]"
      />

      <span
        class="text-18 absolute inset-0 flex items-center justify-center font-bold text-white lining-nums"
      >
        {{ props.actionLeft }}/{{ props.actionTotal }}
      </span>
    </span>

    <ATooltip v-if="hasEffects" :text="effectsText">
      <span
        class="pointer-events-auto absolute top-0 -left-2 flex size-46 items-center justify-center"
        data-effect-badge
      >
        <EffectIcon class="size-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.55)]" />

        <Icon
          name="lucide:zap"
          class="text-ink absolute inset-0 m-auto size-28 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
          aria-hidden="true"
        />
      </span>
    </ATooltip>

    <span
      v-if="props.hp != null"
      class="pointer-events-none absolute -right-2 -bottom-6 flex size-46 items-center justify-center"
      aria-hidden="true"
    >
      <APicture
        :src="HEART_ART"
        provider="none"
        preset="heroArt"
        alt=""
        class="size-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.55)]"
      />

      <span
        class="text-18 absolute inset-0 flex items-center justify-center font-bold text-white lining-nums"
      >
        {{ props.hp }}
      </span>
    </span>
  </div>
</template>

<script setup>
// Гекс героя
import ATooltip from '~/components/atoms/ATooltip.vue';
import APicture from '~/components/atoms/APicture.vue';
import AHexagon from '~/components/atoms/AHexagon.vue';
import { useHero } from '~/composables/ui/useHero.js';
import { HEX_PLATE_COLOR } from '#shared/constants/tuning.js';
import { HEART_ART } from '~/constants/heart.js';
import { ACTION_ART } from '~/constants/rail.js';
import EffectIcon from '~/svg/game/effect.svg';

const props = defineProps({
  portrait: { type: String, default: '' },
  name: { type: String, default: '' },
  color: { type: String, default: '' },
  hp: { type: [Number, String], default: null },
  actions: { type: String, default: '' },
  actionLeft: { type: Number, default: null },
  actionTotal: { type: Number, default: null },
  active: { type: Boolean, default: false },
  dead: { type: Boolean, default: false },
  // цвет группы игроков — подсветка нижней грани гекса (`SEAT_GROUP_COLORS` в `shared/constants/tuning.js`):
  // места одного аккаунта красятся одним цветом, новый владелец берёт следующий по порядку
  groupColor: { type: String, default: '' },
  silent: { type: Boolean, default: false },
  label: { type: String, default: '' },
  // постоянные эффекты на этого героя (`shared/constants/effects.js`): пусто — круга нет вовсе
  effects: { type: Array, default: () => [] },
});

const emit = defineEmits(['click']);

const { name, portrait, initials } = useHero(() => ({
  name: props.name,
  portrait: props.portrait,
}));

// Круг «на герое действует постоянный эффект»: одна иконка на все эффекты, а что именно действует —
// читается в подсказке. Показывается только у того, на кого эффект действует.
const hasEffects = computed(() => (props.effects ?? []).length > 0);
const effectsText = computed(() =>
  (props.effects ?? [])
    .map(effect => String(effect?.text ?? ''))
    .filter(Boolean)
    .join('\n'),
);

/**
 * Рамка и подложка гекса. Обводка всегда в тоне героя, а у героя, чей ход, — **светлая золотая**
 * (в сетке героев у золотой рамки тёмный низ: там он сходится в точку, а на широком гексе лёг бы
 * длинной бурой полосой по нижней грани). Толщина рамки — 3 единицы, как линии-переходы на канва-карте
 * (`STROKE.edge` в `useBoardGeometry.js`, пресет `app/ui/hexagon.js`).
 * **Фон под аватаром — один на всех** (`HEX_PLATE_COLOR`): принадлежность к группе игроков показывает
 * линия по нижней грани гекса в цвете группы (`SEAT_GROUP_COLORS`, `shared/constants/tuning.js`).
 *
 * Фон под аватаром — это подложка самого `<picture>` (пресет `app/ui/picture.js`), а не тело гекса:
 * аватар рисуется поверх тела, и подложка гекса под ним не видна.
 */
const skin = computed(() => ({
  hexagon_frame: props.active
    ? 'bg-gradient-to-b from-[#fff3d6] to-[#f2d29a]'
    : 'bg-[var(--hero-color)]',
}));

/**
 * Тень и свечение гекса живут **на обёртке**, а не на самом гексе: `clip-path` срезает собственную тень
 * фигуры, поэтому и внешняя тень, и золотой ореол стоят в `filter` родителя. Тень лёгкая и есть всегда —
 * гекс отделяется от стола; свечение — только у героя, чей ход, и в три слоя: в два его не читали
 * с места (замечание владельца). Морковный `accent` остался у кнопок и выбора на доске.
 */
const hexFilter = computed(() => {
  const parts = [
    'drop-shadow(0 calc(var(--spacing) * 2) calc(var(--spacing) * 5) rgba(0, 0, 0, 0.45))',
  ];
  if (props.active) {
    parts.push(
      'drop-shadow(0 0 calc(var(--spacing) * 2) color-mix(in srgb, var(--color-gold-soft) 85%, transparent))',
      'drop-shadow(0 0 calc(var(--spacing) * 6) color-mix(in srgb, var(--color-gold-soft) 65%, transparent))',
      'drop-shadow(0 0 calc(var(--spacing) * 16) color-mix(in srgb, var(--color-gold-soft) 40%, transparent))',
    );
  }

  return { filter: parts.join(' ') };
});

/**
 * Кадр героя в гексе — как на странице героев (`molecules/heroes/HeroHex.vue`): арт вписывается
 * целиком, без обрезки низа. Гекс здесь широкий, поэтому по бокам остаются полосы плашки,
 * зато голова и плечи стоят на той же высоте, что и в сетке героев.
 */
const pictureUi = computed(() => ({ picture_img: 'object-contain' }));

/**
 * Подложка гекса — не плоская плашка, а мягкий градиент: сверху плашка светлее (свет падает сверху,
 * как на остальной доске), к низу уходит в глубину, где лежит линия группы. Тон один на всех
 * (`HEX_PLATE_COLOR`), поэтому градиент считается от него и остаётся общей подложкой.
 */
const plateGradient = `linear-gradient(170deg, color-mix(in srgb, ${HEX_PLATE_COLOR} 76%, #ffffff 24%) 0%, ${HEX_PLATE_COLOR} 52%, color-mix(in srgb, ${HEX_PLATE_COLOR} 70%, #05070a 30%) 100%)`;

const pictureStyle = computed(() => ({ background: plateGradient }));

/** Подложка инициалов — тот же градиент: у героя без портрета место читается линией группы. */
const initialsTint = computed(() => plateGradient);
</script>
