<template>
  <div
    class="pointer-events-none relative h-150 w-173 shrink-0"
    :style="{
      '--hero-color': props.color || 'var(--color-line)',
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
          <AHexagon class="size-full" :ui="skin" :frame-style="frameStyle">
            <APicture
              v-if="portrait"
              :src="portrait"
              provider="none"
              :alt="name"
              :ui="{ picture_img: 'object-contain scale-110' }"
              :style="plateStyle"
              :class="['size-full', props.dead && 'grayscale']"
            />

            <span
              v-else
              class="flex size-full items-center justify-center"
              :style="plateStyle"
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
          <span class="flex flex-col items-center gap-4">
            <span class="text-14 leading-none font-semibold tracking-[0.08em] uppercase">
              {{ name
              }}<span v-if="ownerName" data-hex-owner class="text-14 text-dim">
                ({{ ownerName }})</span
              >
            </span>

            <span v-if="props.item" class="text-14 text-dim leading-none">{{ props.item }}</span>
          </span>
        </template>
      </ATooltip>
    </div>

    <button
      v-if="controlArt"
      type="button"
      data-control-badge
      class="pointer-events-auto absolute -top-2 left-6 flex size-36 items-center justify-center rounded-full bg-[#d6d9db]"
      :aria-label="controlLabel"
      @click="emit('ownerClick', $event)"
    >
      <APicture
        :src="controlArt"
        provider="none"
        preset="heroArt"
        alt=""
        aria-hidden="true"
        class="relative size-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.55)]"
      />
    </button>

    <span
      v-if="props.teamColor"
      class="team-dot pointer-events-none absolute -top-2 right-6 size-20 rounded-full"
      :style="{ '--team-color': props.teamColor }"
      aria-hidden="true"
    />

    <span
      v-if="props.active && props.actionTotal"
      class="pointer-events-none absolute -bottom-6 -left-2 flex size-46 items-center justify-center"
      data-action-badge
      aria-hidden="true"
    >
      <APicture
        src="/images/game/action.webp"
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
      <span class="block size-full" :style="heartStyle">
        <APicture
          src="/images/game/heart.webp"
          provider="none"
          preset="heroArt"
          alt=""
          class="size-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.55)]"
        />
      </span>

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
import { useHero } from '~/composables/heroes/useHero.js';
import { HEART_TONES, heartToneKey } from '~/constants/health.js';
import { BATTLE_ROLE_COLORS, HEX_PLATE_GRADIENT } from '#shared/constants/tuning.js';

const props = defineProps({
  portrait: { type: String, default: '' },
  name: { type: String, default: '' },
  color: { type: String, default: '' },
  // цвет команды: в командной игре рисует мигающую точку в правом верхнем углу гекса
  teamColor: { type: String, default: '' },
  hp: { type: [Number, String], default: null },
  hpPercent: { type: Number, default: null },
  item: { type: String, default: '' },
  actionLeft: { type: Number, default: null },
  actionTotal: { type: Number, default: null },
  active: { type: Boolean, default: false },
  dead: { type: Boolean, default: false },
  // управление местом: 'ai' — бот, иначе человек
  control: { type: String, default: '' },
  // роль игрока в идущей битве: 'attacker' | 'defender' | ''
  battleRole: { type: String, default: '' },
  // кто играет за героя: «бот» или имя человека — для подсказки
  owner: { type: String, default: '' },
  silent: { type: Boolean, default: false },
  label: { type: String, default: '' },
});

const emit = defineEmits(['click', 'ownerClick']);

const { name, portrait, initials } = useHero(() => ({
  name: props.name,
  portrait: props.portrait,
}));

/**
 * Рамка гекса — цвет героя; в бою на время роли она красная/голубая (`frameStyle`). У того, чей ход,
 * к ней добавляется свечение (см. `hexFilter`). Принадлежность к команде показывает мигающая точка
 * цвета команды в правом верхнем углу гекса. Толщина рамки — 3 единицы, как линии-переходы на 3D-доске
 * (`app/ui/hexagon.js`).
 *
 * Фон под аватаром — это подложка самого `<picture>` (пресет `app/ui/picture.js`), а не тело гекса:
 * аватар рисуется поверх тела, и подложка гекса под ним не видна.
 */
const skin = computed(() => ({
  hexagon_frame: 'bg-[var(--hero-color)]',
}));

/** Рамка гекса на время боя красится в тон роли: атакующий красный, защитник голубой. */
const frameStyle = computed(() => {
  const color = BATTLE_ROLE_COLORS[props.battleRole];
  return color ? { background: color } : null;
});

const heartStyle = computed(() => ({
  filter: HEART_TONES[heartToneKey(props.hpPercent)],
}));

const controlArt = computed(() => {
  if (props.control === 'ai') return '/images/game/control-bot.webp';
  if (props.control === 'human') return '/images/game/control-human.webp';
  return '';
});
const controlLabel = computed(() => (props.control === 'ai' ? 'Бот' : 'Человек'));
const ownerName = computed(() => {
  const owner = String(props.owner ?? '').trim();
  return owner && owner !== name.value ? owner : '';
});

/**
 * Тень и свечение гекса живут **на обёртке**, а не на самом гексе: `clip-path` срезает собственную тень
 * фигуры, поэтому и внешняя тень, и ореол стоят в `filter` родителя. Тень лёгкая и есть всегда —
 * гекс отделяется от стола; свечение — только у героя, чей ход, цветом самого героя и в три слоя
 * (2/95%, 6/80%, 16/55%): так активный гекс читается цветом героя, а не золотом. В бою у героя уже
 * горит цветная рамка роли, поэтому свечение активного гекса там снято.
 */
const hexFilter = computed(() => {
  const parts = [
    'drop-shadow(0 calc(var(--spacing) * 2) calc(var(--spacing) * 5) rgba(0, 0, 0, 0.45))',
  ];
  // В бою у героя уже есть цветная рамка роли; свечение активного героя там лишнее
  if (props.active && !props.battleRole) {
    parts.push(
      'drop-shadow(0 0 calc(var(--spacing) * 2) color-mix(in srgb, var(--hero-color) 95%, transparent))',
      'drop-shadow(0 0 calc(var(--spacing) * 6) color-mix(in srgb, var(--hero-color) 80%, transparent))',
      'drop-shadow(0 0 calc(var(--spacing) * 16) color-mix(in srgb, var(--hero-color) 55%, transparent))',
    );
  }

  return { filter: parts.join(' ') };
});

/**
 * Подложка гекса — мягкий градиент (`HEX_PLATE_GRADIENT`): сверху светлее, к низу в глубину.
 * Она одна на всех и в бою не меняется: роль атакующего/защитника показывает рамка гекса.
 */
const plateStyle = { background: HEX_PLATE_GRADIENT };
</script>
