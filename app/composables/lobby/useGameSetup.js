import { computed, markRaw, ref, toValue, watch } from 'vue';
import { shuffleBySeed } from '#shared/helpers/random.js';
import { shuffleTeamSeats } from './shuffleTeamSeats.js';
import AInput from '~/components/atoms/AInput.vue';
import ASelect from '~/components/atoms/ASelect.vue';
import ASwitch from '~/components/atoms/ASwitch.vue';
import { TOOLTIPS } from '~/constants/tooltips.js';
import {
  GAME_SETUP_CELLS_OPTIONS,
  GAME_SETUP_MODE,
  GAME_SETUP_TIME_LIMITS,
} from '~/constants/game-setup.js';
import { useSortable } from '~/composables/ui/useSortable';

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
    props: { options: GAME_SETUP_TIME_LIMITS, 'aria-label': 'Лимит времени на расстановку' },
    help: TOOLTIPS.gameSetup.placementLimit(),
    helpLabel: 'Подсказка: время на расстановку',
  },
  {
    key: 'actionLimit',
    kind: markRaw(ASelect),
    label: 'Время на действие',
    value: '0',
    wrap: 'w-240 shrink-0',
    props: { options: GAME_SETUP_TIME_LIMITS, 'aria-label': 'Лимит времени на действие' },
    help: TOOLTIPS.gameSetup.actionLimit(),
    helpLabel: 'Подсказка: время на действие',
  },
  {
    key: 'cells',
    kind: markRaw(ASelect),
    label: 'Размер поля',
    value: 'auto',
    wrap: 'w-240 shrink-0',
    props: { options: GAME_SETUP_CELLS_OPTIONS, 'aria-label': 'Размер поля' },
    help: TOOLTIPS.gameSetup.boardSize(),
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
    help: TOOLTIPS.gameSetup.seed(),
    helpLabel: 'Подсказка: сид партии',
    action: {
      icon: 'lucide:dices',
      label: 'Случайный сид',
      tooltip: TOOLTIPS.gameSetup.rollSeed(),
    },
  },
];

export const useGameSetup = heroesSource => {
  const heroes = computed(() => toValue(heroesSource) ?? []);

  const settingsFields = ref(createSettingsFields());

  const fieldValue = key => settingsFields.value.find(field => field.key === key)?.value;
  const isTeamGame = computed(() => Boolean(fieldValue('teams')));

  const setFieldValue = (key, value) => {
    const field = settingsFields.value.find(entry => entry.key === key);
    if (field) field.value = value;
    if (key === 'teams' && value) syncTeamSlots();
  };

  const slots = ref([]);
  const announcement = ref('');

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
  };

  let filled = false;

  watch(
    heroes,
    list => {
      if (!list.length) return;
      if (!filled) {
        filled = true;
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

  const validationError = computed(() => {
    if (!humansCount.value) return 'Нужен хотя бы один человек в партии.';
    if (!fieldValue('randomHeroes') && slots.value.some(slot => !slot.heroId)) {
      return 'У каждого места должен быть герой.';
    }
    return '';
  });

  const canStart = computed(
    () =>
      (isTeamGame.value ? slots.value.length === 4 : slots.value.length >= 2) &&
      humansCount.value >= 1 &&
      (fieldValue('randomHeroes') || slots.value.every(slot => slot.heroId)),
  );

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

  const prepareParty = nickSource => {
    const seedNumber = seedValue();
    setFieldValue('seedText', String(seedNumber));
    const ordered = fieldValue('randomPlaces')
      ? shuffleTeamSeats(slots.value, seedNumber, { teams: isTeamGame.value })
      : slots.value;
    const placed = fieldValue('randomHeroes') ? dealHeroes(ordered, seedNumber) : ordered;
    const chosen = placed.find(slot => slot.control === 'human') ?? placed[0];

    return {
      seedNumber,
      body: {
        mapId: 'generated',
        mode: isTeamGame.value ? 'teams' : GAME_SETUP_MODE,
        seed: seedNumber,
        cells: fieldValue('cells') === 'auto' ? undefined : Number(fieldValue('cells')),
        actionLimit: Number(fieldValue('actionLimit')) || 0,
        placementLimit: Number(fieldValue('placementLimit')) || 0,
        heroes: placed.map((slot, index) => ({
          heroId: slot.heroId,
          team: isTeamGame.value ? (index < 2 ? 'A' : 'B') : String.fromCharCode(65 + index),
          order: index + 1,
          control: slot.control,
          name: slot.control === 'human' ? String(toValue(nickSource) ?? '').trim() : '',
        })),
        playerId: chosen.heroId,
      },
    };
  };

  const resetSetup = () => {
    settingsFields.value = createSettingsFields();
    resetSlots();
    announcement.value = '';
  };

  return {
    heroes,
    settingsFields,
    slots,
    announcement,
    fieldValue,
    setFieldValue,
    onFieldAction,
    isTeamGame,
    canAddSlot,
    canRemoveSlot,
    draggingIndex,
    overIndex,
    handleProps,
    targetProps,
    addSlot,
    removeSlot,
    moveBy,
    validationError,
    canStart,
    prepareParty,
    resetSetup,
  };
};
