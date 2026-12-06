<template>
  <div
    class="pointer-events-none relative h-150 w-173 shrink-0"
    :style="{
      '--hero-color': props.color || 'var(--color-line)',
      '--frame-color': props.frameColor || props.color || 'var(--color-line)',
    }"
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
        </button>

        <template #content>
          <span class="flex flex-col items-center gap-2">
            <span class="text-14 leading-none font-semibold tracking-[0.08em] uppercase">
              {{ name
              }}<span v-if="ownerName" data-hex-owner class="text-12 text-dim">
                ({{ ownerName }})</span
              >
            </span>

            <span v-if="props.actions" class="text-12 text-dim leading-none">{{
              props.actions
            }}</span>
          </span>
        </template>
      </ATooltip>
    </div>

    <span
      v-if="controlArt"
      data-control-badge
      class="pointer-events-none absolute -top-2 left-6 flex size-36 items-center justify-center rounded-full bg-[#d6d9db]"
      role="img"
      :aria-label="controlLabel"
    >
      <APicture
        :src="controlArt"
        provider="none"
        preset="heroArt"
        alt=""
        aria-hidden="true"
        class="relative size-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.55)]"
      />
    </span>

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
import { HEX_PLATE_GRADIENT } from '#shared/constants/tuning.js';
import { HEART_ART } from '~/constants/heart.js';
import { ACTION_ART, CONTROL_ART } from '~/constants/rail.js';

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
  // цвет рамки: в командной игре общий на команду, иначе — цвет своего героя
  frameColor: { type: String, default: '' },
  // управление местом: 'ai' — бот, иначе человек
  control: { type: String, default: '' },
  // кто играет за героя: «бот» или имя человека — для подсказки
  owner: { type: String, default: '' },
  silent: { type: Boolean, default: false },
  label: { type: String, default: '' },
});

const emit = defineEmits(['click']);

const { name, portrait, initials } = useHero(() => ({
  name: props.name,
  portrait: props.portrait,
}));

/**
 * Рамка гекса: обводка в цвете команды (в игре «каждый сам за себя» — цвет героя), у того, чей ход, —
 * светлая золотая. Толщина — 3 единицы, как линии-переходы на канва-карте (`STROKE.edge`
 * в `useBoardGeometry.js`, пресет `app/ui/hexagon.js`).
 *
 * Фон под аватаром — это подложка самого `<picture>` (пресет `app/ui/picture.js`), а не тело гекса:
 * аватар рисуется поверх тела, и подложка гекса под ним не видна.
 */
const skin = computed(() => ({
  hexagon_frame: props.active
    ? 'bg-gradient-to-b from-[#fff3d6] to-[#f2d29a]'
    : 'bg-[var(--frame-color)]',
}));

const controlArt = computed(() => CONTROL_ART[props.control] ?? '');
const controlLabel = computed(() => (props.control === 'ai' ? 'Бот' : 'Человек'));
const ownerName = computed(() => {
  const owner = String(props.owner ?? '').trim();
  return owner && owner !== name.value ? owner : '';
});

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
 * Подложка гекса — мягкий градиент из `HEX_PLATE_GRADIENT` (`shared/constants/tuning.js`): сверху
 * светлее, к низу в глубину. Тон один на всех, поэтому градиент считается от `HEX_PLATE_COLOR` и
 * остаётся общей подложкой; тем же градиентом залита заглушка арта карты.
 */
const pictureStyle = computed(() => ({ background: HEX_PLATE_GRADIENT }));

/** Подложка инициалов — тот же градиент: у героя без портрета место читается линией группы. */
const initialsTint = computed(() => HEX_PLATE_GRADIENT);
</script>
