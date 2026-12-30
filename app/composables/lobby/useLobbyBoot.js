import { TIMEOUTS } from '#shared/constants/tuning.js';
import { useSeason } from '../api/season.js';
import { useTips } from '../api/tips.js';
import { useProfile } from '../profile/useProfile.js';

export const useLobbyReady = () => useState('lobby:ready', () => false);

export const useLobbyBoot = () => {
  const ready = useLobbyReady();
  const content = useState('lobby:content', () => null);
  const { load } = useProfile();
  // сезон и советы — контент с сервера: ждём их вместе со списком лобби, иначе подпись и строка
  // под меню появятся позже
  const { load: loadSeason } = useSeason();
  const { load: loadTips } = useTips();

  const boot = async () => {
    if (ready.value) return;
    const startedAt = Date.now();

    await Promise.all([
      load().catch(() => {}),
      $fetch('/api/content/setup')
        .then(data => {
          content.value = data;
        })
        .catch(() => {
          content.value = null;
        }),
      loadSeason().catch(() => {}),
      loadTips().catch(() => {}),
    ]);

    const left = TIMEOUTS.lobbyBoot - (Date.now() - startedAt);
    if (left > 0) await new Promise(resolve => setTimeout(resolve, left));

    ready.value = true;
  };

  return { ready, content, boot };
};
