<template>
  <section>
    <div class="party-menu-frame rounded-10 relative flex w-440 max-w-full flex-col p-24">
      <nav
        ref="menuRef"
        class="flex flex-col gap-8"
        aria-label="Главное меню"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
      >
        <AButton
          v-for="item in MENU_ITEMS"
          :key="item.id"
          variant="party"
          class="lobby-menu-item h-52"
          data-menu-item
          @click="emit('select', item)"
        >
          <span class="text-20 tracking-[0.12em] uppercase">{{ item.title }}</span>
        </AButton>
      </nav>

      <div class="flex flex-col items-center gap-6 pt-16">
        <div class="party-menu-divider h-2 w-full" aria-hidden="true" />
        <p
          v-if="props.season"
          class="text-gold-light mt-6 text-14 tracking-[0.08em] uppercase"
        >
          {{ props.season }}
        </p>
        <p v-if="tip" class="text-dim/70 text-14 tracking-[0.1em] uppercase" aria-live="polite">
          {{ tip }}
        </p>
      </div>
    </div>
  </section>
</template>

<script setup>
// Меню лоббиы
import { MENU_ITEMS } from '#shared/constants/ui.js';
import AButton from '~/components/atoms/AButton.vue';
import { useTips } from '~/composables/api/tips.js';

const props = defineProps({
  season: { type: String, default: '' },
});

const emit = defineEmits(['select']);

const TIP_INTERVAL_MS = 7000;

const menuRef = ref(null);
const tipIndex = ref(0);
const { tips } = useTips();

const tip = computed(() =>
  tips.value.length ? tips.value[tipIndex.value % tips.value.length] : '',
);

let tipTimer = null;

onMounted(() => {
  tipTimer = setInterval(() => {
    if (!tips.value.length) return;
    tipIndex.value = (tipIndex.value + 1) % tips.value.length;
  }, TIP_INTERVAL_MS);
});

onBeforeUnmount(() => clearInterval(tipTimer));

const move = step => {
  const buttons = [...(menuRef.value?.querySelectorAll('button[data-menu-item]') ?? [])];
  if (!buttons.length) return;
  const current = buttons.indexOf(document.activeElement);
  const next = current < 0 ? 0 : (current + step + buttons.length) % buttons.length;
  buttons[next]?.focus();
};
</script>
