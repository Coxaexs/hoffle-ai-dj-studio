export type UiLang = 'en' | 'tr';

export const UI_COPY: Record<
  UiLang,
  {
    tabs: { booth: string; library: string; prep: string; mixes: string; repos: string };
    header: {
      simple: string;
      pro: string;
      rec: string;
      enableSound: string;
      muted: string;
      liveAudio: string;
      shortcuts: string;
      dropTitle: string;
      dropSub: string;
    };
    booth: {
      startSet: string;
      pauseSet: string;
      resumeSet: string;
      mixNow: string;
      manual: string;
      autoDj: string;
      realDj: string;
      anyMood: string;
      songMoves: string;
      songMovesHint: string;
      songMovesNone: string;
      crateTitle: string;
      addFiles: string;
      smartOrder: string;
      clear: string;
      emptyTitle: string;
      emptyBody: string;
      openLibrary: string;
      connectRepo: string;
    };
  }
> = {
  en: {
    tabs: {
      booth: 'Live Booth',
      library: 'Library',
      prep: 'Prep Lab',
      mixes: 'Mix Editor',
      repos: 'Data Repos & Settings',
    },
    header: {
      simple: 'Simple',
      pro: 'Pro',
      rec: 'Rec',
      enableSound: 'Enable Sound',
      muted: 'Muted',
      liveAudio: 'Live Audio',
      shortcuts: 'Shortcuts',
      dropTitle: 'Drop audio files to mix locally',
      dropSub: 'MP3 · FLAC · OGG · OPUS · WAV · M4A · AIFF',
    },
    booth: {
      startSet: 'Start AI DJ Set',
      pauseSet: 'Pause Set',
      resumeSet: 'Resume Set',
      mixNow: 'Mix Now',
      manual: 'Manual',
      autoDj: 'Auto DJ',
      realDj: 'Real DJ AI',
      anyMood: 'Any Mood',
      songMoves: 'Song Moves',
      songMovesHint: 'Real DJ listens to each song beforehand and prepares a few moments in it: half-time drums, a breath before the chorus, another singer for a verse. Needs stems.',
      songMovesNone: 'none fit',
      crateTitle: 'Up Next Crate',
      addFiles: 'Add Audio Files',
      smartOrder: 'Harmonic Order',
      clear: 'Clear',
      emptyTitle: 'Ready at the Hoffle decks.',
      emptyBody:
        'Drop any MP3, FLAC, OGG or WAV right into this window to play on the go, or add your music folder in Library so Real DJ can plan full sets.',
      openLibrary: 'Open Library',
      connectRepo: 'Connect ai-dj-data Repo',
    },
  },
  tr: {
    tabs: {
      booth: 'Canlı Kabin',
      library: 'Kütüphane',
      prep: 'Hazırlık Lab',
      mixes: 'Geçiş Editörü',
      repos: 'Veri Reposu & Ayarlar',
    },
    header: {
      simple: 'Sade',
      pro: 'Pro',
      rec: 'Kayıt',
      enableSound: 'Sesi Aç',
      muted: 'Sessiz',
      liveAudio: 'Canlı Ses',
      shortcuts: 'Kısayollar',
      dropTitle: 'Yerel miks için ses dosyalarını bırak',
      dropSub: 'MP3 · FLAC · OGG · OPUS · WAV · M4A · AIFF',
    },
    booth: {
      startSet: 'AI DJ Setini Başlat',
      pauseSet: 'Duraklat',
      resumeSet: 'Devam Et',
      mixNow: 'Şimdi Geçiş Yap',
      manual: 'Manuel',
      autoDj: 'Oto DJ',
      realDj: 'Real DJ AI',
      anyMood: 'Her Mod',
      songMoves: 'Şarkı İçi Dokunuşlar',
      songMovesHint: 'Real DJ her şarkıyı önceden dinler ve içine birkaç an hazırlar: yarım hıza inen davul, nakarattan önce kısa bir nefes, bir kıtayı söyleyen başka bir ses. Şarkının parçalara ayrılmış olması gerekir.',
      songMovesNone: 'uygun yer yok',
      crateTitle: 'Sıradaki Kasa',
      addFiles: 'Ses Dosyası Ekle',
      smartOrder: 'Harmonik Sırala',
      clear: 'Temizle',
      emptyTitle: 'Hoffle kabini hazır.',
      emptyBody:
        'MP3, FLAC, OGG veya WAV dosyalarını doğrudan pencereye sürükleyip anında çalabilir ya da Kütüphane’den müzik klasörünü ekleyip Real DJ’in tam set planlamasını izleyebilirsin.',
      openLibrary: 'Kütüphaneyi Aç',
      connectRepo: 'ai-dj-data Reposu Bağla',
    },
  },
};
