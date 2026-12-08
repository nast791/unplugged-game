<template>
  <AModal name="settings" title="Настройки" @open-change="onOpenChange">
    <div class="flex flex-col gap-16">
      <div class="flex flex-col gap-12">
        <div class="flex flex-col gap-4">
          <span class="text-18">Фон стола</span>
          <span class="text-16 text-dim"
            >Плитки показывают, как выглядит экран партии: обводки поля подстраиваются под тон
            фона.</span
          >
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

        <p v-if="!items.length" class="text-16 text-dim">Загружаем фоны…</p>
      </div>

      <ARadioGroup
        v-model="draft.animation"
        :label="SETTINGS_GROUP_TITLE"
        :options="ANIMATION_SPEED_OPTIONS"
        data-animation-speed
        class="border-line border-t-2 pt-20"
      />

      <p class="text-14 text-dim leading-[1.2]">{{ hint }}</p>

      <div class="border-line flex items-start justify-between gap-16 border-t-2 pt-20">
        <div class="flex flex-col gap-4">
          <span class="text-18">Названия земель при наведении</span>
          <span class="text-16 text-dim"
            >Наведите курсор на клетку без бойца — над ней появится название земли. У цветной клетки
            перечислены все её земли.</span
          >
        </div>
        <ASwitch
          :model-value="draft.landHints"
          aria-label="Названия земель при наведении"
          @update:model-value="value => (draft.landHints = value)"
        />
      </div>
    </div>

    <template #footer>
      <AButton @click="save">Сохранить</AButton>
    </template>
  </AModal>
</template>

<script setup>
// Настройки
import AButton from '~/components/atoms/AButton.vue';
import AModal from '~/components/atoms/AModal.vue';
import APicture from '~/components/atoms/APicture.vue';
import ARadioGroup from '~/components/atoms/ARadioGroup.vue';
import ASwitch from '~/components/atoms/ASwitch.vue';
import { ANIMATION_SPEED_OPTIONS } from '~/constants/animation.js';
import { closeModal } from '~/composables/ui/useModal.js';
import { useScreenBackground } from '~/composables/ui/useScreenBackground.js';
import { useSettings } from '~/composables/ui/useSettings.js';

const SETTINGS_GROUP_TITLE = 'Скорость анимации';

const { animation, setAnimation, landHints, setLandHints } = useSettings();
// Фоны — контент с сервера: плитки строятся по списку, выбранный id живёт в настройках
const { items, background, setBackground } = useScreenBackground();

/**
 * Окно ничего не применяет по клику: правки копятся в черновике и уходят в настройки только по
 * «Сохранить». Закрыли окно — черновик выброшен, настройки остались прежними.
 */
const draft = reactive({
  animation: animation.value,
  landHints: landHints.value,
  backgroundId: background.value?.id ?? null,
});

const syncDraft = () => {
  draft.animation = animation.value;
  draft.landHints = landHints.value;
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

const hint = computed(() => {
  const label =
    ANIMATION_SPEED_OPTIONS.find(option => option.value === draft.animation)?.label ?? 'Средне';
  return `Будет: ${label}. Скорость задаёт паузы в окне битвы, перелёт карт и показ урона: быстрее — короче, медленнее — есть время прочитать. Совсем без пауз процесс не читается, поэтому нижняя граница — «быстро».`;
});

const save = () => {
  if (draft.animation !== animation.value) setAnimation(draft.animation);
  if (draft.landHints !== landHints.value) setLandHints(draft.landHints);
  if (draft.backgroundId && draft.backgroundId !== background.value?.id) {
    setBackground(draft.backgroundId);
  }
  closeModal('settings');
};
</script>
