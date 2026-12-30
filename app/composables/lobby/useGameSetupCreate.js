import { computed, onBeforeUnmount, ref, toValue, watch } from 'vue';
import { useGameView } from '~/composables/game/useGameView';
import { useProfile } from '~/composables/profile/useProfile.js';
import { closeModal, useIsModalOpen } from '~/composables/ui/useModal';

const LOBBY = '/';

export const useGameSetupCreate = ({ setup, navigate }) => {
  const { seed, seedView, discard } = useGameView();
  const { nick } = useProfile();
  const isOpen = useIsModalOpen('gameSetup');

  const pending = ref(false);
  const navigating = ref(false);
  const error = ref('');

  let attempt = 0;
  let controller = null;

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
  const errorMessage = computed(() => setup.validationError.value || error.value);

  const resetStatus = () => {
    pending.value = false;
    navigating.value = false;
  };

  watch(isOpen, open => {
    if (open) {
      resetStatus();
      return;
    }
    setup.resetSetup();
    error.value = '';
    resetStatus();
  });

  const goto = (to, options) => {
    const nav = toValue(navigate);
    return nav ? nav(to, options) : navigateTo(to, options);
  };

  const start = async () => {
    if (!setup.canStart.value || busy.value) return;
    const token = (attempt += 1);
    const request = new AbortController();
    controller = request;
    const mine = () => attempt === token;
    pending.value = true;
    error.value = '';
    try {
      const { body } = setup.prepareParty(nick);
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

      await goto({ path: '/game', query: { gameId: res.id, playerId: body.playerId } });
      if (mine()) return;

      // отменили, пока экран партии открывался: партию не оставляем, адрес — снова лобби
      discard();
      await goto(LOBBY, { replace: true });
    } catch (err) {
      if (!mine()) return;
      error.value = err instanceof Error ? err.message : String(err);
      resetStatus();
    }
  };

  const cancel = () => {
    const wasBusy = busy.value;
    attempt += 1;
    controller?.abort();
    controller = null;
    resetStatus();
    if (wasBusy) {
      setup.announcement.value = 'Начало партии отменено, вы в лобби.';
      discard();
    }
    closeModal('gameSetup');
    // отмена всегда возвращает в лобби: в адресе не остаётся ни партии, ни экрана игры
    goto(LOBBY, { replace: true });
  };

  const closeSetup = () => {
    if (busy.value) return;
    closeModal('gameSetup');
  };

  onBeforeUnmount(() => {
    attempt += 1;
    controller?.abort();
    controller = null;
  });

  return { busy, startLabel, statusText, errorMessage, start, cancel, closeSetup };
};
