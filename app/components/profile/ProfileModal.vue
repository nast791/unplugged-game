<template>
  <AModal
    name="profile"
    title="Профиль"
    preset="modalParty"
    :close-btn="false"
    :ui="modalUi"
  >
    <template #header>
      <header class="relative shrink-0">
        <div class="flex items-end justify-between gap-24 pt-24 px-24">
          <div class="flex items-center gap-12 pb-16">
            <h2
              class="text-26 leading-none font-normal tracking-[0.12em] whitespace-nowrap text-white uppercase"
            >
              Профиль
            </h2>
          </div>

          <ATabs
            v-if="!seatView"
            v-model="activeTab"
            :items="PROFILE_TABS"
            preset="heroCardTabs"
            indicator
            class="min-w-0"
          />
        </div>

        <div class="absolute top-4 right-8">
          <AClose label="Закрыть профиль" @click="close" />
        </div>

        <div class="party-menu-divider mx-24 h-2 shrink-0" aria-hidden="true" />
      </header>
    </template>

    <div class="flex flex-col flex-1">
      <ProfileIdentity
        v-if="botSeat"
        :avatar-image="DEFAULT_PROFILE_AVATAR"
        nick="Бот"
        title="Искусственный интеллект"
      />
      <ProfileOverviewTab
        v-else-if="seatView || activeTab === 'overview'"
        :profile="viewedProfile"
      />
      <ProfileAvatarTab v-else-if="activeTab === 'avatar'" ref="avatarTab" />
      <ProfileStatisticsTab v-else-if="activeTab === 'statistics'" />
    </div>

    <template v-if="!seatView" #footer>
      <ModalFooter :error="saveError">
        <AButton
          variant="cancel"
          class="h-52 min-w-180"
          :disabled="saving"
          @click="close"
        >
          Отмена
        </AButton>
        <AButton
          variant="bronze"
          class="h-52 min-w-180"
          :loading="saving"
          @click="save"
        >
          Сохранить
        </AButton>
      </ModalFooter>
    </template>
  </AModal>
</template>

<script setup>
// Профиль игрока: шапка с вкладками, содержимое вкладок и футер
import { DEFAULT_PROFILE_AVATAR, PROFILE_TABS } from '#shared/constants/ui.js';
import AButton from '~/components/atoms/AButton.vue';
import AClose from '~/components/atoms/AClose.vue';
import AModal from '~/components/atoms/AModal.vue';
import ATabs from '~/components/atoms/ATabs.vue';
import ModalFooter from '~/components/modals/ModalFooter.vue';
import ProfileAvatarTab from '~/components/profile/ProfileAvatarTab.vue';
import ProfileIdentity from '~/components/profile/ProfileIdentity.vue';
import ProfileOverviewTab from '~/components/profile/ProfileOverviewTab.vue';
import ProfileStatisticsTab from '~/components/profile/ProfileStatisticsTab.vue';
import { useProfile } from '~/composables/profile/useProfile.js';
import { closeModal, useIsModalOpen, useModalPayload } from '~/composables/ui/useModal.js';

const { profile: ownProfile, reload } = useProfile();
const activeTab = ref(PROFILE_TABS[0].id);
const isOpen = useIsModalOpen('profile');
const payload = useModalPayload('profile');
const seatView = computed(() => Boolean(payload.value?.seat));
const botSeat = computed(
  () => seatView.value && String(payload.value?.seat?.control ?? '') === 'ai',
);
const modalUi = computed(() => ({
  modal_content: seatView.value ? 'w-750' : 'w-750 h-750',
  modal_body: 'flex flex-col flex-1 gap-20 p-24',
}));
const viewedProfile = computed(() => (seatView.value && !botSeat.value ? ownProfile.value : null));
const avatarTab = ref(null);
const saving = ref(false);
const saveError = ref('');

const close = () => closeModal('profile');

const save = async () => {
  if (saving.value) return;
  saveError.value = '';
  if (activeTab.value === 'avatar') {
    if (!avatarTab.value) return;
    saving.value = true;
    try {
      await avatarTab.value.save();
    } catch (error) {
      saveError.value =
        error?.data?.message || error?.message || 'Не удалось сохранить профиль';
      return;
    } finally {
      saving.value = false;
    }
  }
  close();
};

watch(
  isOpen,
  open => {
    if (!open) return;
    activeTab.value = PROFILE_TABS[0].id;
    saveError.value = '';
    void reload();
  },
  { immediate: true },
);

watch(activeTab, () => {
  saveError.value = '';
});
</script>
