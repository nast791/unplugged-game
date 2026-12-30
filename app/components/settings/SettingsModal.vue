<template>
  <AModal
    name="settings"
    title="Настройки"
    preset="modalParty"
    :close-btn="false"
    @open-change="onOpenChange"
  >
    <template #header>
      <ModalHeader
        title="Настройки"
        close-label="Закрыть настройки"
        @close="closeModal('settings')"
      />
    </template>

    <div class="grid grid-cols-1 gap-24 md:grid-cols-2">
      <div class="flex min-w-0 flex-col gap-16">
        <div class="flex items-center gap-8">
          <h3 class="text-20 text-ink">Фон стола</h3>
          <AHelp :text="TOOLTIPS.settings.background()" label="Подсказка: фон стола" />
        </div>

        <div class="grid grid-cols-2 gap-12 md:grid-cols-3" role="group" aria-label="Фон стола">
          <button
            v-for="option in items"
            :key="option.id"
            type="button"
            data-background-tile
            :data-background-id="option.id"
            :aria-pressed="draft.backgroundId === option.id"
            class="group rounded-6 flex flex-col overflow-hidden border-2 text-left transition-colors"
            :class="
              draft.backgroundId === option.id
                ? 'border-gold-light'
                : 'border-line hover:border-gray'
            "
            @click="draft.backgroundId = option.id"
          >
            <APicture
              :src="option.url"
              provider="none"
              :alt="`Фон «${option.title}»`"
              width="320"
              height="180"
              class="aspect-video w-full"
            />
            <span
              class="text-16 px-10 py-8"
              :class="draft.backgroundId === option.id ? 'text-gold-light' : 'text-ink'"
              >{{ option.title }}</span
            >
          </button>
        </div>

        <p v-if="!items.length" class="text-15 text-dim">Загружаем фоны…</p>
      </div>

      <div class="border-line/70 flex min-w-0 flex-col gap-16 md:border-l-2 md:pl-24">
        <SettingsForm :fields="settingsFields" @update:field="setFieldValue" />
      </div>
    </div>

    <template #footer>
      <ModalFooter>
        <AButton variant="cancel" class="h-52 min-w-180" @click="closeModal('settings')">
          Отмена
        </AButton>
        <AButton variant="bronze" class="h-52 min-w-180" @click="save">Сохранить</AButton>
      </ModalFooter>
    </template>
  </AModal>
</template>

<script setup>
// Настройки
import { markRaw } from 'vue';
import AButton from '~/components/atoms/AButton.vue';
import AHelp from '~/components/atoms/AHelp.vue';
import AModal from '~/components/atoms/AModal.vue';
import APicture from '~/components/atoms/APicture.vue';
import ARadioGroup from '~/components/atoms/ARadioGroup.vue';
import ASwitch from '~/components/atoms/ASwitch.vue';
import SettingsForm from '~/components/settings/SettingsForm.vue';
import ModalFooter from '~/components/modals/ModalFooter.vue';
import ModalHeader from '~/components/modals/ModalHeader.vue';
import { ANIMATION_SPEED_OPTIONS } from '~/constants/animation.js';
import { TOOLTIPS } from '~/constants/tooltips.js';
import { closeModal } from '~/composables/ui/useModal.js';
import { useScreenBackground } from '~/composables/settings/useScreenBackground.js';
import { useSettings } from '~/composables/settings/useSettings.js';

const {
  animation,
  setAnimation,
  landHints,
  setLandHints,
  battleManualFinish,
  setBattleManualFinish,
} = useSettings();
// Фоны — контент с сервера: плитки строятся по списку, выбранный id живёт в настройках
const { items, background, setBackground } = useScreenBackground();

/**
 * Окно ничего не применяет по клику: правки копятся в черновике и уходят в настройки только по
 * «Сохранить». Закрыли окно — черновик выброшен, настройки остались прежними.
 */
const draft = reactive({
  animation: animation.value,
  landHints: landHints.value,
  battleManualFinish: battleManualFinish.value,
  backgroundId: background.value?.id ?? null,
});

const syncDraft = () => {
  draft.animation = animation.value;
  draft.landHints = landHints.value;
  draft.battleManualFinish = battleManualFinish.value;
  draft.backgroundId = background.value?.id ?? null;
};

// Окно открыли заново — черновик снова равен сохранённым настройкам
const onOpenChange = open => {
  if (open) syncDraft();
};

// Список фонов приходит с сервера: пока его нет, черновик берёт применённый фон
watch(background, value => {
  if (value?.id && !draft.backgroundId) draft.backgroundId = value.id;
});

const settingsFields = computed(() => [
  {
    key: 'animation',
    kind: markRaw(ARadioGroup),
    label: 'Скорость анимации',
    stack: true,
    value: draft.animation,
    props: { 'options': ANIMATION_SPEED_OPTIONS, 'aria-label': 'Скорость анимации' },
  },
  {
    key: 'landHints',
    kind: markRaw(ASwitch),
    label: 'Названия земель при наведении',
    value: draft.landHints,
    help: 'Наведите курсор на клетку без бойца — над ней появится название земли. У цветной клетки перечислены все её земли.',
    helpLabel: 'Подсказка: названия земель при наведении',
    props: { 'aria-label': 'Названия земель при наведении' },
  },
  {
    key: 'battleManualFinish',
    kind: markRaw(ASwitch),
    label: 'Ручное завершение битвы',
    value: draft.battleManualFinish,
    help: 'В локальной партии битва ждёт кнопку «Завершить битву» — и против компьютера, и когда вы ведёте несколько мест (в том числе сами с собой). Выключено — битва закроется сама через 3 секунды после расчёта.',
    helpLabel: 'Подсказка: ручное завершение битвы',
    props: { 'aria-label': 'Ручное завершение битвы' },
  },
]);

const setFieldValue = (key, value) => {
  if (key === 'animation') draft.animation = value;
  else if (key === 'landHints') draft.landHints = value;
  else if (key === 'battleManualFinish') draft.battleManualFinish = value;
};

const save = () => {
  if (draft.animation !== animation.value) setAnimation(draft.animation);
  if (draft.landHints !== landHints.value) setLandHints(draft.landHints);
  if (draft.battleManualFinish !== battleManualFinish.value) {
    setBattleManualFinish(draft.battleManualFinish);
  }
  if (draft.backgroundId && draft.backgroundId !== background.value?.id) {
    setBackground(draft.backgroundId);
  }
  closeModal('settings');
};
</script>
