<template>
  <AModal
    name="table"
    title="Одиночный режим"
    :error="errorMessage"
    :close-on-overlay="!busy"
    :close-on-escape="!busy"
  >
    <div class="flex flex-col gap-20" :class="busy ? 'opacity-60' : ''">
      <p class="text-16 text-dim">
        2–4 места: люди и компьютер в любом сочетании, каждый сам за себя. Поле собирает генератор
        по сиду партии. За местами людей играет тот, кто сидит за этим экраном: на карточках у них
        его имя, а у места компьютера имени нет.
      </p>

      <fieldset class="contents" :disabled="busy">
        <p id="setup-order-hint" class="text-16 text-dim">
          Порядок мест — это порядок хода. Место переезжает за ручку
          <Icon
            name="lucide:grip-vertical"
            class="inline size-16 align-text-bottom"
            aria-hidden="true"
          />
          справа или стрелками рядом с ней; вместе с героем едет и управление. Плашка с именем героя
          подсвечивается при наведении и ведёт на его страницу: умение, бойцы и карты.
        </p>

        <div class="flex flex-col gap-8">
          <div
            v-for="(slot, index) in slots"
            :key="slot.id"
            v-bind="targetProps(index)"
            class="rounded-4 flex flex-col gap-12 border-2 px-12 py-8 transition-colors"
            :class="rowClass(index)"
          >
            <div class="relative flex flex-wrap items-center gap-12">
              <span class="text-16 text-dim w-90">{{
                randomPlaces ? 'Место —' : `Место ${index + 1}`
              }}</span>

              <ARadioGroup
                :model-value="slot.control"
                inline
                :options="CONTROLS"
                @update:model-value="value => setControl(slot, value)"
              />

              <AButton
                v-if="canRemoveSlot"
                icon
                variant="ghost"
                class="absolute top-[20%] -right-10 -translate-y-1/2 md:top-[60%] md:right-0"
                aria-label="Убрать место"
                @click="removeSlot(index)"
              >
                <Icon name="lucide:trash-2" class="size-16" aria-hidden="true" />
              </AButton>
            </div>

            <div class="flex flex-wrap items-center gap-12">
              <ASelect
                v-if="!randomHeroes"
                v-model="slot.heroId"
                class="min-w-200 flex-1"
                :options="heroOptions(index)"
                :aria-label="`Герой места ${index + 1}`"
              />
              <span v-else class="text-16 text-dim min-w-200 flex-1">Случайный герой</span>
            </div>

            <div class="flex flex-wrap items-center gap-12">
              <ATooltip
                v-if="!randomHeroes && currentHero(slot.heroId)"
                :text="TOOLTIPS.tableSetup.heroPage({ name: currentHero(slot.heroId).name })"
              >
                <a
                  :href="`/heroes?hero=${slot.heroId}`"
                  target="_blank"
                  rel="noopener"
                  class="group relative block shrink-0"
                  :aria-label="`Открыть страницу героя: ${currentHero(slot.heroId).name}`"
                >
                  <AAvatar
                    :src="currentHero(slot.heroId).portrait || ''"
                    :alt="currentHero(slot.heroId).name"
                    :ui="HERO_PLATE"
                    :style="{
                      '--hero-color': currentHero(slot.heroId).color || 'var(--color-surface-2)',
                    }"
                  >
                    <template #fallback>
                      <span
                        class="text-16 text-app group-hover:text-app/70 max-w-full truncate px-8 transition-colors"
                        >{{ currentHero(slot.heroId).name }}</span
                      >
                    </template>
                  </AAvatar>
                </a>
              </ATooltip>

              <div class="ml-auto flex items-center gap-4">
                <AButton
                  icon
                  variant="ghost"
                  class="px-6"
                  :disabled="randomPlaces || index === 0"
                  :aria-label="`Поднять место ${index + 1} выше`"
                  aria-describedby="setup-order-hint"
                  @click="moveBy(index, -1)"
                >
                  <Icon name="lucide:arrow-up" class="size-16" aria-hidden="true" />
                </AButton>

                <AButton
                  icon
                  variant="ghost"
                  class="px-6"
                  :disabled="randomPlaces || index === slots.length - 1"
                  :aria-label="`Опустить место ${index + 1} ниже`"
                  aria-describedby="setup-order-hint"
                  @click="moveBy(index, 1)"
                >
                  <Icon name="lucide:arrow-down" class="size-16" aria-hidden="true" />
                </AButton>

                <AButton
                  v-bind="handleProps(index)"
                  data-sortable-handle
                  icon
                  variant="ghost"
                  tabindex="-1"
                  aria-hidden="true"
                  :class="
                    randomPlaces
                      ? 'cursor-not-allowed opacity-40'
                      : 'cursor-grab touch-none active:cursor-grabbing'
                  "
                >
                  <Icon name="lucide:grip-vertical" class="size-16" />
                </AButton>
              </div>
            </div>
          </div>

          <AButton v-if="canAddSlot" variant="ghost" class="self-start" @click="addSlot">
            <Icon name="lucide:plus" class="size-16" aria-hidden="true" />
            Добавить место
          </AButton>
        </div>

        <div class="border-line flex flex-col gap-20 border-t-2 pt-20">
          <div class="flex items-start justify-between gap-16">
            <div class="flex flex-col gap-4">
              <span class="text-18">Случайные герои</span>
              <span class="text-16 text-dim"
                >Раздаются по сиду, выбирать не нужно — как в «Хаосе».</span
              >
            </div>
            <ASwitch v-model="randomHeroes" aria-label="Случайные герои" />
          </div>

          <div class="flex items-start justify-between gap-16">
            <div class="flex flex-col gap-4">
              <span class="text-18">Случайные места</span>
              <span class="text-16 text-dim"
                >Порядок мест тоже определяет сид, а не эта разметка.</span
              >
            </div>
            <ASwitch v-model="randomPlaces" aria-label="Случайные места" />
          </div>

          <div class="flex items-start justify-between gap-16">
            <div class="flex flex-col gap-4">
              <span class="text-18">Лимит времени на расстановку</span>
              <span class="text-16 text-dim"
                >Один бюджет на всю первую фазу: пока бойцы не расставлены, партия не началась, и
                часы партии ещё не идут.
                <strong>Время вышло — кто не успел, выбывает из партии</strong> (автоматическая
                сдача). За место компьютера не сдаём: за него играет клиент.</span
              >
            </div>
            <ASelect
              v-model="placementLimit"
              class="w-220"
              :options="TIME_LIMITS"
              aria-label="Лимит времени на расстановку"
            />
          </div>

          <div class="flex items-start justify-between gap-16">
            <div class="flex flex-col gap-4">
              <span class="text-18">Лимит времени на действие</span>
              <span class="text-16 text-dim"
                >Время на одно решение — объявление карты, шаг, выбор цели, ответ в битве. Ход
                состоит из решений, поэтому лимит и считается на действие.
                <strong>Время вышло — игрок выбывает из партии</strong> (автоматическая
                сдача).</span
              >
            </div>
            <ASelect
              v-model="actionLimit"
              class="w-220"
              :options="TIME_LIMITS"
              aria-label="Лимит времени на действие"
            />
          </div>

          <div class="flex items-start justify-between gap-16">
            <div class="flex flex-col gap-4">
              <span class="text-18">Размер поля</span>
              <span class="text-16 text-dim"
                >«Авто» — генератор выберет сам по сиду (28–38 клеток).</span
              >
            </div>
            <ASelect
              v-model="cells"
              class="w-220"
              :options="CELLS_OPTIONS"
              aria-label="Размер поля"
            />
          </div>

          <AInput
            v-model="seedText"
            label="Сид партии"
            numeric
            :maxlength="10"
            placeholder="Случайный"
            hint="Одно и то же число даёт одно и то же поле: сид нужен, чтобы повторить стол или разобрать партию. Пусто — сид выберется сам."
          >
            <template #next="{ focus }">
              <ATooltip :text="TOOLTIPS.tableSetup.rollSeed()">
                <AButton icon variant="ghost" aria-label="Случайный сид" @click="rollSeed(focus)">
                  <Icon name="lucide:dices" class="size-16" aria-hidden="true" />
                </AButton>
              </ATooltip>
            </template>
          </AInput>
        </div>
      </fieldset>
    </div>

    <VisuallyHidden aria-live="polite">{{ announcement }}</VisuallyHidden>

    <template #footer>
      <p v-if="busy" class="text-16 text-dim mr-auto" role="status">{{ statusText }}</p>
      <AButton variant="secondary" @click="cancel">Отмена</AButton>
      <AButton :disabled="busy || !canStart" :loading="busy" @click="start">
        {{ startLabel }}
      </AButton>
    </template>
  </AModal>
</template>

<script setup>
// Создание партии
import { VisuallyHidden } from 'reka-ui';
import { CELLS_LIMIT } from '#shared/helpers/mapGenerator.js';
import { shuffleBySeed } from '#shared/helpers/random.js';
import AAvatar from '~/components/atoms/AAvatar.vue';
import AButton from '~/components/atoms/AButton.vue';
import AInput from '~/components/atoms/AInput.vue';
import AModal from '~/components/atoms/AModal.vue';
import ARadioGroup from '~/components/atoms/ARadioGroup.vue';
import ASelect from '~/components/atoms/ASelect.vue';
import ASwitch from '~/components/atoms/ASwitch.vue';
import ATooltip from '~/components/atoms/ATooltip.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { useGameView } from '~/composables/game/useGameView';
import { useProfile } from '~/composables/ui/useProfile.js';
import { useSortable } from '~/composables/ui/useSortable';
import { closeModal, useIsModalOpen } from '~/composables/ui/useModal';

const props = defineProps({
  content: { type: Object, default: () => null },

  navigate: { type: Function, default: null },
});

const { seed, seedView, discard } = useGameView();
const { nick } = useProfile();

const heroes = computed(() => props.content?.heroes ?? []);

const MODE = 'table';

const CONTROLS = [
  { value: 'human', label: 'Человек' },
  { value: 'ai', label: 'Компьютер' },
];

const TIME_LIMITS = [
  { value: '0', label: 'Без лимита' },
  { value: '30', label: '30 секунд' },
  { value: '60', label: '1 минута' },
  { value: '120', label: '2 минуты' },
  { value: '300', label: '5 минут' },
];

const CELLS_OPTIONS = [
  { value: 'auto', label: 'Авто' },
  ...Array.from({ length: CELLS_LIMIT.max - CELLS_LIMIT.min + 1 }, (_, index) => {
    const cells = CELLS_LIMIT.min + index;
    return { value: String(cells), label: `${cells} клеток` };
  }),
];

const slots = ref([]);
const pending = ref(false);
const navigating = ref(false);
const error = ref('');
const filled = ref(false);
const announcement = ref('');
const randomHeroes = ref(false);
const randomPlaces = ref(false);
const actionLimit = ref('0');
const placementLimit = ref('0');
const cells = ref('auto');
const seedText = ref('');

const isOpen = useIsModalOpen('table');
const busy = computed(() => pending.value || navigating.value);
const startLabel = computed(() => {
  if (navigating.value) return 'Начало партии…';
  return pending.value ? 'Создание…' : 'Начать';
});
const statusText = computed(() => {
  if (!busy.value) return '';
  return navigating.value
    ? 'Партия собрана, открываем экран игры.'
    : 'Партия собирается — это займёт несколько секунд.';
});

watch(isOpen, open => {
  if (open) {
    pending.value = false;
    navigating.value = false;
  }
});

let attempt = 0;
let controller = null;

let slotSeq = 0;
const makeSlot = (control = 'ai', heroId = '') => ({
  id: `slot_${(slotSeq += 1)}`,
  control,
  heroId,
});

const setControl = (slot, value) => {
  slot.control = String(value);
};

const {
  draggingIndex,
  overIndex,
  handleProps,
  targetProps,
  moveBy: reorderBy,
} = useSortable(slots, {
  mode: 'swap',
  disabled: () => randomPlaces.value,
});

const currentHero = id => heroes.value.find(hero => hero.id === id) ?? null;

const HERO_PLATE = {
  avatar_root:
    'h-48 w-192 rounded-md border-transparent bg-[var(--hero-color)] transition-[filter] group-hover:brightness-110',
};

const moveBy = (index, step) => {
  if (randomPlaces.value) return;
  const to = reorderBy(index, step);
  if (to === null) return;
  announcement.value = `Место ${index + 1} заняло место ${to + 1}`;
};

const rowClass = index => {
  if (draggingIndex.value === index) return 'border-accent/60 bg-surface-2';
  if (overIndex.value === index) return 'border-accent bg-surface-2';
  return 'border-line';
};

const fillHeroes = list => {
  const taken = [];
  return list.map((slot, index) => {
    const free = heroes.value.find(hero => !taken.includes(hero.id));
    const heroId =
      slot.heroId && !taken.includes(slot.heroId)
        ? slot.heroId
        : (free?.id ?? heroes.value[index % (heroes.value.length || 1)]?.id ?? '');
    if (heroId) taken.push(heroId);
    return { ...slot, heroId };
  });
};

const resetSlots = () => {
  slots.value = fillHeroes([makeSlot('human'), makeSlot('ai')]);
  error.value = '';
};

watch(
  heroes,
  list => {
    if (!list.length) return;
    if (!filled.value) {
      filled.value = true;
      resetSlots();
      return;
    }
    slots.value = fillHeroes(slots.value);
  },
  { immediate: true },
);

const usedElsewhere = index => slots.value.filter((_, i) => i !== index).map(slot => slot.heroId);

const heroOptions = index =>
  heroes.value.map(hero => ({
    value: hero.id,
    label: `${hero.name}${hero.health ? ` · ${hero.health} hp` : ''}`,
    disabled: usedElsewhere(index).includes(hero.id),
  }));

const humansCount = computed(() => slots.value.filter(slot => slot.control === 'human').length);
const canAddSlot = computed(() => slots.value.length < 4);
const canRemoveSlot = computed(() => slots.value.length > 2);

const addSlot = () => {
  if (!canAddSlot.value) return;
  slots.value = fillHeroes([...slots.value, makeSlot('ai')]);
};

const removeSlot = index => {
  if (!canRemoveSlot.value) return;
  slots.value = fillHeroes(slots.value.filter((_, i) => i !== index));
};

const canStart = computed(
  () =>
    slots.value.length >= 2 &&
    humansCount.value >= 1 &&
    (randomHeroes.value || slots.value.every(slot => slot.heroId)),
);

const errorMessage = computed(() => {
  if (!humansCount.value) return 'Нужен хотя бы один человек за столом.';
  if (!randomHeroes.value && slots.value.some(slot => !slot.heroId)) {
    return 'У каждого места должен быть герой.';
  }
  return error.value;
});

const randomSeed = () => Math.floor(Math.random() * 0x100000000);

const rollSeed = focus => {
  seedText.value = String(randomSeed());
  focus?.();
};

const seedValue = () => {
  const value = Number(seedText.value);
  return seedText.value !== '' && Number.isInteger(value) ? value : randomSeed();
};

const dealHeroes = (list, seedNumber) => {
  const pool = shuffleBySeed(
    heroes.value.map(hero => hero.id),
    seedNumber + 1,
  );
  if (!pool.length) return list;
  return list.map((slot, index) => ({ ...slot, heroId: pool[index % pool.length] }));
};

const LOBBY = '/';

const goto = (to, options) =>
  props.navigate ? props.navigate(to, options) : navigateTo(to, options);

const start = async () => {
  if (!canStart.value || busy.value) return;
  const token = (attempt += 1);
  const request = new AbortController();
  controller = request;
  const mine = () => attempt === token;
  pending.value = true;
  error.value = '';
  try {
    const seedNumber = seedValue();
    seedText.value = String(seedNumber);
    const ordered = randomPlaces.value ? shuffleBySeed(slots.value, seedNumber) : slots.value;
    const placed = randomHeroes.value ? dealHeroes(ordered, seedNumber) : ordered;
    const chosen = placed.find(slot => slot.control === 'human') ?? placed[0];

    const body = {
      mapId: 'generated',
      mode: MODE,
      seed: seedNumber,
      cells: cells.value === 'auto' ? undefined : Number(cells.value),
      actionLimit: Number(actionLimit.value) || 0,
      placementLimit: Number(placementLimit.value) || 0,
      heroes: placed.map((slot, index) => ({
        heroId: slot.heroId,
        team: String.fromCharCode(65 + index),
        order: index + 1,
        control: slot.control,
        name: slot.control === 'human' ? String(nick.value ?? '').trim() : '',
      })),
      playerId: chosen.heroId,
    };
    const res = await $fetch('/api/game/create', {
      method: 'POST',
      body,
      signal: request.signal,
    });
    if (!mine()) return;

    seed(res.host, body.playerId);
    seedView(res);
    pending.value = false;
    navigating.value = true;

    const to = { path: '/game', query: { gameId: res.id, playerId: body.playerId } };
    await goto(to);
    if (mine()) return;

    // отменили, пока экран партии открывался: партию не оставляем, адрес — снова лобби
    discard();
    await goto(LOBBY, { replace: true });
  } catch (err) {
    if (!mine()) return;
    error.value = err instanceof Error ? err.message : String(err);
    pending.value = false;
    navigating.value = false;
  }
};

const cancel = () => {
  const wasBusy = busy.value;
  attempt += 1;
  controller?.abort();
  controller = null;
  pending.value = false;
  navigating.value = false;
  if (wasBusy) {
    announcement.value = 'Начало партии отменено, вы в лобби.';
    discard();
  }
  closeModal('table');
  // отмена всегда возвращает в лобби: в адресе не остаётся ни партии, ни экрана игры
  goto(LOBBY, { replace: true });
};

onBeforeUnmount(() => {
  attempt += 1;
  controller?.abort();
  controller = null;
});
</script>
