<template>
  <AModal
    name="table"
    title="Битва"
    preset="modalParty"
    :close-btn="false"
    :close-on-overlay="!busy"
    :close-on-escape="!busy"
  >
    <template #header>
      <ModalHeader
        title="Битва"
        :help="TOOLTIPS.tableSetup.mode()"
        help-label="Подсказка: битва"
        close-label="Закрыть настройку партии"
        :disabled="busy"
        @close="closeSetup"
      />
    </template>

    <fieldset class="contents" :disabled="busy">
      <div class="grid grid-cols-1 gap-24 md:grid-cols-2" :class="busy ? 'opacity-60' : ''">
        <TableSetupParticipants
          :slots="slots"
          :heroes="heroes"
          :controls="CONTROLS"
          :can-add="canAddSlot"
          :can-remove="canRemoveSlot"
          :random-heroes="fieldValue('randomHeroes')"
          :random-places="fieldValue('randomPlaces')"
          :teams="isTeamGame"
          :dragging-index="draggingIndex"
          :over-index="overIndex"
          :handle-props="handleProps"
          :target-props="targetProps"
          @add="addSlot"
          @remove="removeSlot"
          @move="moveBy"
        />

        <div class="border-line/70 min-w-0 md:border-l-2 md:pl-24">
          <SettingsForm
            :fields="settingsFields"
            @update:field="setFieldValue"
            @action="onFieldAction"
          />
        </div>
      </div>
    </fieldset>

    <VisuallyHidden aria-live="polite">{{ announcement }}</VisuallyHidden>

    <template #footer>
      <ModalFooter :error="errorMessage" :status="busy ? statusText : ''">
        <AButton variant="cancel" class="h-52 min-w-180" @click="cancel">Отмена</AButton>
        <AButton
          variant="bronze"
          class="h-52 min-w-180"
          :ui="{
            spinner: 'size-18 shrink-0 animate-spin rounded-full border-2 border-line border-t-gold-soft',
          }"
          :disabled="busy || !canStart"
          :loading="busy"
          @click="start"
        >
          {{ startLabel }}
        </AButton>
      </ModalFooter>
    </template>
  </AModal>
</template>

<script setup>
// Создание партии
import { VisuallyHidden } from 'reka-ui';
import { markRaw } from 'vue';
import { CELLS_LIMIT } from '#shared/helpers/mapGenerator.js';
import { shuffleBySeed } from '#shared/helpers/random.js';
import AButton from '~/components/atoms/AButton.vue';
import AInput from '~/components/atoms/AInput.vue';
import AModal from '~/components/atoms/AModal.vue';
import ASelect from '~/components/atoms/ASelect.vue';
import ASwitch from '~/components/atoms/ASwitch.vue';
import SettingsForm from '~/components/molecules/forms/SettingsForm.vue';
import TableSetupParticipants from '~/components/molecules/forms/TableSetupParticipants.vue';
import ModalFooter from '~/components/molecules/modals/ModalFooter.vue';
import ModalHeader from '~/components/molecules/modals/ModalHeader.vue';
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
  { value: '180', label: '3 минуты' },
  { value: '240', label: '4 минуты' },
  { value: '300', label: '5 минут' },
  { value: '360', label: '6 минут' },
  { value: '420', label: '7 минут' },
  { value: '480', label: '8 минут' },
  { value: '540', label: '9 минут' },
  { value: '600', label: '10 минут' },
];

const CELLS_OPTIONS = [
  { value: 'auto', label: 'Авто' },
  ...Array.from({ length: CELLS_LIMIT.max - CELLS_LIMIT.min + 1 }, (_, index) => {
    const cells = CELLS_LIMIT.min + index;
    return { value: String(cells), label: `${cells} клеток` };
  }),
];

const createSettingsFields = () => [
  {
    key: 'randomHeroes',
    kind: markRaw(ASwitch),
    label: 'Случайные герои',
    value: false,
    props: { 'aria-label': 'Случайные герои' },
  },
  {
    key: 'randomPlaces',
    kind: markRaw(ASwitch),
    label: 'Случайные места',
    value: false,
    props: { 'aria-label': 'Случайные места' },
  },
  {
    key: 'teams',
    kind: markRaw(ASwitch),
    label: 'Командная игра (2×2)',
    value: false,
    props: { 'aria-label': 'Командная игра (2×2)' },
  },
  {
    key: 'placementLimit',
    kind: markRaw(ASelect),
    label: 'Время на расстановку',
    value: '0',
    wrap: 'w-240 shrink-0',
    props: { options: TIME_LIMITS, 'aria-label': 'Лимит времени на расстановку' },
    help: TOOLTIPS.tableSetup.placementLimit(),
    helpLabel: 'Подсказка: время на расстановку',
  },
  {
    key: 'actionLimit',
    kind: markRaw(ASelect),
    label: 'Время на действие',
    value: '0',
    wrap: 'w-240 shrink-0',
    props: { options: TIME_LIMITS, 'aria-label': 'Лимит времени на действие' },
    help: TOOLTIPS.tableSetup.actionLimit(),
    helpLabel: 'Подсказка: время на действие',
  },
  {
    key: 'cells',
    kind: markRaw(ASelect),
    label: 'Размер поля',
    value: 'auto',
    wrap: 'w-240 shrink-0',
    props: { options: CELLS_OPTIONS, 'aria-label': 'Размер поля' },
    help: TOOLTIPS.tableSetup.boardSize(),
    helpLabel: 'Подсказка: размер поля',
  },
  {
    key: 'seedText',
    kind: markRaw(AInput),
    label: 'Сид партии',
    value: '',
    wrap: 'w-240 shrink-0',
    props: {
      numeric: true,
      maxlength: 10,
      placeholder: 'Случайный',
      'aria-label': 'Сид партии',
    },
    help: TOOLTIPS.tableSetup.seed(),
    helpLabel: 'Подсказка: сид партии',
    action: {
      icon: 'lucide:dices',
      label: 'Случайный сид',
      tooltip: TOOLTIPS.tableSetup.rollSeed(),
    },
  },
];

const settingsFields = ref(createSettingsFields());

const fieldValue = key => settingsFields.value.find(field => field.key === key)?.value;
const isTeamGame = computed(() => Boolean(fieldValue('teams')));

const setFieldValue = (key, value) => {
  const field = settingsFields.value.find(entry => entry.key === key);
  if (field) field.value = value;
  if (key === 'teams' && value) syncTeamSlots();
};

const slots = ref([]);
const pending = ref(false);
const navigating = ref(false);
const error = ref('');
const filled = ref(false);
const announcement = ref('');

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
    return;
  }
  resetSetup();
});

let attempt = 0;
let controller = null;

let slotSeq = 0;
const makeSlot = (control = 'ai', heroId = '') => ({
  id: `slot_${(slotSeq += 1)}`,
  control,
  heroId,
});

const {
  draggingIndex,
  overIndex,
  handleProps,
  targetProps,
  moveBy: reorderBy,
} = useSortable(slots, {
  mode: 'swap',
  disabled: () => fieldValue('randomPlaces'),
});

const moveBy = (index, step) => {
  if (fieldValue('randomPlaces')) return;
  const to = reorderBy(index, step);
  if (to === null) return;
  announcement.value = `Место ${index + 1} заняло место ${to + 1}`;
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
  slotSeq = 0;
  slots.value = fillHeroes([makeSlot('human'), makeSlot('ai')]);
  error.value = '';
};

const resetSetup = () => {
  settingsFields.value = createSettingsFields();
  resetSlots();
  pending.value = false;
  navigating.value = false;
  error.value = '';
  announcement.value = '';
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

const humansCount = computed(() => slots.value.filter(slot => slot.control === 'human').length);
const canAddSlot = computed(() => !isTeamGame.value && slots.value.length < 4);
const canRemoveSlot = computed(() => !isTeamGame.value && slots.value.length > 2);

const syncTeamSlots = () => {
  if (slots.value.length >= 4) return;
  const extra = Array.from({ length: 4 - slots.value.length }, () => makeSlot('ai'));
  slots.value = fillHeroes([...slots.value, ...extra]);
};

const addSlot = heroId => {
  if (!canAddSlot.value) return;
  slots.value = fillHeroes([...slots.value, makeSlot('ai', heroId ?? '')]);
};

const removeSlot = index => {
  if (!canRemoveSlot.value) return;
  slots.value = fillHeroes(slots.value.filter((_, i) => i !== index));
};

const canStart = computed(
  () =>
    (isTeamGame.value ? slots.value.length === 4 : slots.value.length >= 2) &&
    humansCount.value >= 1 &&
    (fieldValue('randomHeroes') || slots.value.every(slot => slot.heroId)),
);

const errorMessage = computed(() => {
  if (!humansCount.value) return 'Нужен хотя бы один человек в партии.';
  if (!fieldValue('randomHeroes') && slots.value.some(slot => !slot.heroId)) {
    return 'У каждого места должен быть герой.';
  }
  return error.value;
});

const randomSeed = () => Math.floor(Math.random() * 0x100000000);

const rollSeed = () => {
  setFieldValue('seedText', String(randomSeed()));
};

const onFieldAction = key => {
  if (key === 'seedText') rollSeed();
};

const seedValue = () => {
  const value = Number(fieldValue('seedText'));
  return fieldValue('seedText') !== '' && Number.isInteger(value) ? value : randomSeed();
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
    setFieldValue('seedText', String(seedNumber));
    const ordered = fieldValue('randomPlaces')
      ? shuffleBySeed(slots.value, seedNumber)
      : slots.value;
    const placed = fieldValue('randomHeroes') ? dealHeroes(ordered, seedNumber) : ordered;
    const chosen = placed.find(slot => slot.control === 'human') ?? placed[0];

    const body = {
      mapId: 'generated',
      mode: isTeamGame.value ? 'teams' : MODE,
      seed: seedNumber,
      cells: fieldValue('cells') === 'auto' ? undefined : Number(fieldValue('cells')),
      actionLimit: Number(fieldValue('actionLimit')) || 0,
      placementLimit: Number(fieldValue('placementLimit')) || 0,
      heroes: placed.map((slot, index) => ({
        heroId: slot.heroId,
        team: isTeamGame.value ? (index < 2 ? 'A' : 'B') : String.fromCharCode(65 + index),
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

const closeSetup = () => {
  if (busy.value) return;
  closeModal('table');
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
