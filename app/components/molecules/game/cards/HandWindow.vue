<template>
  <CardsWindow
    name="hand"
    :title="title"
    :close-label="closeLabel"
    :status="selectable ? status : ''"
  >
    <div v-if="cards.length" class="flex flex-wrap gap-12">
      <div
        v-for="card in cards"
        :key="keyOf(card)"
        :data-hand-choice="selectable ? keyOf(card) : undefined"
        :class="[
          selectable ? 'cursor-pointer' : null,
          pickedOf(card) ? 'rounded-12 ring-gold-light ring-4' : null,
        ]"
        @click="pick(card)"
      >
        <Card :card="card" mode="window" :disabled="selectable ? card.disabled === true : true" />
      </div>
    </div>

    <p v-else class="text-dim text-15">{{ emptyText }}</p>

    <template v-if="selectable" #footer>
      <AButton
        v-if="picking || limitPick"
        variant="bronze"
        class="min-w-180"
        data-hand-choice-ok
        :disabled="!confirmEnabled"
        @click="onConfirm()"
      >
        {{ confirmLabel }}
      </AButton>
    </template>
  </CardsWindow>
</template>

<script setup>
// Окно карт руки
import AButton from '~/components/atoms/AButton.vue';
import CardsWindow from '~/components/molecules/game/cards/CardsWindow.vue';
import Card from '~/components/molecules/game/cards/Card.vue';
import { useGameSession } from '~/composables/game/useGameSession.js';
import {
  handChoiceConfirmLabel,
  handChoiceStatus,
  sortHandCards,
} from '~/composables/game/useGameHelpers.js';
import { closeModal, openModal, useModalPayload } from '~/composables/ui/useModal.js';

const {
  players,
  you,
  combat,
  targeting,
  choiceHand,
  choiceCount,
  choicePicked,
  choiceRequired,
  choiceConfirmEnabled,
  handLimitPick,
  handLimitDiscardCount,
  discardHandCard,
  pickChoiceCard,
  onFinishAction,
} = useGameSession();

const payload = useModalPayload('hand');
const autoOpened = ref(false);
// выбор карт идёт через «Подтвердить»: клик только отмечает карту (несколько — до count окна)
const staged = ref([]);
const sending = ref(false);

const picking = computed(() => choiceHand.value != null);

const playerId = computed(() =>
  String(choiceHand.value?.playerId ?? payload.value?.playerId ?? ''),
);

const player = computed(
  () => (players.value ?? []).find(item => String(item.id) === playerId.value) ?? null,
);

// Сброс по лимиту руки: фаза держит ход, пока карт больше лимита, поэтому окно открывается само и
// показывает свою руку. Чужую стопку, открытую вручную в это время, это не трогает — она остаётся просмотром.
const limitPick = computed(
  () => handLimitPick.value && String(playerId.value) === String(you.value ?? ''),
);

const limitCount = computed(() => (limitPick.value ? Number(handLimitDiscardCount.value) || 0 : 0));

const selectionCount = computed(() => (limitPick.value ? limitCount.value : choiceCount.value));

const selectionRequired = computed(() => (limitPick.value ? true : choiceRequired.value));

const selectable = computed(() => picking.value || limitPick.value);

const cards = computed(() =>
  picking.value
    ? choiceHand.value.cards
    : sortHandCards(Array.isArray(player.value?.hand) ? player.value.hand : []),
);

const keyOf = card => String(card?.optionId ?? card?.instanceId ?? card?.id ?? '');

const pickedKeys = computed(() => new Set((choicePicked.value ?? []).map(String)));
const stagedKeys = computed(() => new Set(staged.value.map(keyOf)));

const pickedOf = card => {
  const key = keyOf(card);
  return pickedKeys.value.has(key) || stagedKeys.value.has(key);
};

const marked = computed(() => {
  const extra = staged.value.filter(card => !pickedKeys.value.has(keyOf(card))).length;
  return choicePicked.value.length + extra;
});

const pick = card => {
  if (sending.value || !selectable.value) return;
  const key = keyOf(card);
  // уже отмеченная движком карта — часть набора, снять её кликом нельзя
  if (pickedKeys.value.has(key)) return;
  if (stagedKeys.value.has(key)) {
    staged.value = staged.value.filter(entry => keyOf(entry) !== key);
    return;
  }
  // одиночный выбор: клик по другой карте переносит отметку, снимать прежнюю не нужно
  if (selectionCount.value === 1 && pickedKeys.value.size === 0) {
    staged.value = [card];
    return;
  }
  // набор: отметок не больше, чем просит окно или лимит руки
  if (marked.value >= selectionCount.value) return;
  staged.value = [...staged.value, card];
};

const nameOf = id => {
  const entry = (players.value ?? []).find(item => String(item.id) === String(id));
  const hero = [...(entry?.fighters ?? []), ...(entry?.lost ?? [])].find(
    fighter => fighter.type === 'hero',
  );
  return hero?.name || entry?.name || '';
};

const chooserId = computed(
  () => combat.value?.choice?.playerId ?? targeting.value?.playerId ?? you.value,
);

// кто выбирает — всегда имя героя: «Вы» в подсказке не говорит, чья это рука и чей выбор
const who = computed(() => nameOf(chooserId.value) || 'Игрок');

const ZONE_TITLES = { hand: 'Рука', deck: 'Колода', discard: 'Сброс' };
const PLACE_NAMES = { hand: 'руки', deck: 'колоды', discard: 'сброса' };

const zone = computed(() => String(choiceHand.value?.zone ?? 'hand'));

// Чья зона: своя или чужая. Пока выбор идёт по своим колоде и сбросу, разницы нет, но герой-вор
// будет брать из чужой — и голое «в руку» станет двусмысленным. Имя героя не склоняем
// («Амат», «Тото»), поэтому чужую сторону называем «выбравший»/«владелец», а имя уже в начале строки
const ownZone = computed(
  () => String(choiceHand.value?.playerId ?? '') === String(chooserId.value ?? ''),
);

const reason = computed(() => {
  // сброс по лимиту руки: та же судьба карты, что у свойства «сбросьте карту из своей руки»
  if (limitPick.value) return 'она уйдёт в свой сброс';
  const effect = combat.value?.choice?.effect;
  const own = String(chooserId.value) === String(you.value ?? '');
  if (effect === 'bonus') {
    return own ? 'её бонус добавится к вашей карте боя' : 'её бонус добавится к его карте боя';
  }
  if (effect === 'discard') {
    return ownZone.value ? 'она уйдёт в свой сброс' : 'она уйдёт в сброс владельца руки';
  }
  // выбор карты не из руки: карта колоды или сброса — выбранная возвращается в руку выбравшему.
  // Место карты уже названо в начале строки, поэтому здесь только её судьба и адресат
  if (picking.value && zone.value === 'deck') {
    return ownZone.value ? 'она уйдёт в свою руку' : 'она уйдёт в руку выбравшего';
  }
  if (picking.value && zone.value === 'discard') {
    return ownZone.value ? 'она вернётся в свою руку' : 'она вернётся в руку выбравшего';
  }
  // окно по чужой руке (обзор, «Клёв в темноте»): карта уходит из руки противника
  if (String(choiceHand.value?.playerId ?? '') !== String(you.value ?? '')) {
    return 'карта уйдёт в сброс владельца руки';
  }
  return '';
});

const title = computed(() => {
  const label = ZONE_TITLES[zone.value] ?? 'Рука';
  const hero = [...(player.value?.fighters ?? []), ...(player.value?.lost ?? [])].find(
    fighter => fighter.type === 'hero',
  );
  const name = hero?.name || player.value?.name || choiceHand.value?.name || '';
  return name ? `${label}: ${name}` : label;
});

const closeLabel = computed(() => (selectable.value ? 'Свернуть окно' : 'Закрыть руку'));

const status = computed(() =>
  handChoiceStatus({
    picked: marked.value,
    required: selectionRequired.value,
    count: selectionCount.value,
    who: who.value,
    reason: reason.value,
    place: PLACE_NAMES[zone.value] ?? 'руки',
  }),
);

const confirmLabel = computed(() =>
  handChoiceConfirmLabel({
    picked: marked.value,
    required: selectionRequired.value,
    count: selectionCount.value,
  }),
);

const confirmEnabled = computed(() => {
  if (sending.value) return false;
  if (limitPick.value) return limitCount.value > 0 && marked.value >= limitCount.value;
  if (staged.value.length === 0) return choiceConfirmEnabled.value;
  return !choiceRequired.value || marked.value >= choiceCount.value;
});

const onConfirm = async () => {
  if (sending.value) return;
  const cards = [...staged.value];
  if (limitPick.value) {
    if (cards.length < limitCount.value) return;
    sending.value = true;
    try {
      for (const card of cards) await discardHandCard(card);
    } finally {
      staged.value = [];
      sending.value = false;
    }
    return;
  }
  if (cards.length === 0) {
    onFinishAction();
    return;
  }
  // пауза боя применяет карту сразу (движок сам сбрасывает её), окно вариантов — отметкой и «Подтвердить»
  if (combat.value?.choice) {
    staged.value = [];
    pickChoiceCard(cards[0]);
    return;
  }
  sending.value = true;
  try {
    for (const card of cards) await pickChoiceCard(card);
    // окно вариантов ещё открыто — подтверждаем его тем же нажатием; если движок применил выбор сам, не шлём лишнего
    if (targeting.value) await onFinishAction();
  } finally {
    // Отметки держим до конца отправки: иначе на время ответа сервера подпись и статус
    // успевают показать промежуточное «выбрано 1», хотя набор уже полон.
    staged.value = [];
    sending.value = false;
  }
};

const emptyText = computed(() =>
  picking.value
    ? `В ${(ZONE_TITLES[zone.value] ?? 'руке').toLowerCase()} нечего выбрать`
    : 'Эти карты сейчас скрыты от вас — видно только их число',
);

// Кто открывает окно: выбор карты из руки в окне эффекта (`choiceHand`) или сброс по лимиту руки
// (`handLimitPick`). Пустая строка — повода нет.
const autoId = computed(() => {
  if (choiceHand.value?.playerId != null) return String(choiceHand.value.playerId);
  return handLimitPick.value ? String(you.value ?? '') : '';
});

// Окно открывает сам движок: пока выбор карты или сброс по лимиту идут, окно открыто; кончились —
// закрылось (второй элемент — просто повод перечитать: у одного игрока бывает несколько окон подряд).
watch(
  () => [autoId.value, combat.value?.choice?.source ?? ''],
  ([id]) => {
    staged.value = [];
    if (id) {
      autoOpened.value = true;
      openModal('hand', { playerId: id, picking: true });
      return;
    }
    if (autoOpened.value) {
      autoOpened.value = false;
      closeModal('hand');
    }
  },
  { immediate: true },
);
</script>
