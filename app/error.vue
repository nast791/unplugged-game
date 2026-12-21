<template>
  <section
    class="lobby-root bg-app text-ink relative flex h-dvh items-center justify-center overflow-hidden px-24"
  >
    <div class="lobby-backdrop pointer-events-none absolute inset-0" aria-hidden="true" />

    <div
      class="party-menu-frame rounded-10 relative z-10 flex w-720 max-w-full flex-col items-center gap-16 px-40 py-36 text-center"
    >
      <div
        class="from-[#fff7e3] via-gold-light to-gold-soft size-84 rounded-12 shrink-0 bg-gradient-to-br p-3 shadow-[0_0_calc(var(--spacing)*18)_rgba(242,210,154,0.18)]"
      >
        <div class="bg-app/90 flex size-full items-center justify-center rounded-8">
          <Icon :name="icon" class="text-gold-soft size-32!" aria-hidden="true" />
        </div>
      </div>

      <p class="text-gold-light text-24 font-medium tracking-[0.12em] uppercase">{{ code }}</p>

      <h1 class="text-26 leading-none font-normal tracking-[0.12em] text-white uppercase">
        {{ title }}
      </h1>

      <span class="party-menu-divider h-2 w-full" aria-hidden="true" />

      <p class="text-dim text-16 max-w-600 leading-[1.35]">{{ text }}</p>

      <AButton variant="bronze" class="min-w-180" @click="toLobby()">В лобби</AButton>
    </div>
  </section>
</template>

<script setup>
import AButton from '~/components/atoms/AButton.vue';

const props = defineProps({
  error: { type: Object, default: null },
});

const route = useRoute();

const code = computed(() => Number(props.error?.statusCode) || 500);
const missing = computed(() => code.value === 404);
const inParty = computed(() => String(route.path ?? '').startsWith('/game'));

const icon = computed(() => (missing.value ? 'lucide:compass' : 'lucide:triangle-alert'));

const title = computed(() => {
  if (!missing.value) return 'Страница не открылась';
  return inParty.value ? 'Партия не найдена' : 'Страница не найдена';
});

const text = computed(() => {
  const own = typeof props.error?.message === 'string' ? props.error.message.trim() : '';
  if (own && !own.startsWith('[GET]') && !own.startsWith('[POST]')) return own;
  if (!missing.value) return 'Попробуйте ещё раз — если повторяется, начните новую партию.';
  return inParty.value ? 'Такой партии у сервера нет.' : 'Такого адреса в игре нет.';
});

const toLobby = () => clearError({ redirect: '/' });
</script>
