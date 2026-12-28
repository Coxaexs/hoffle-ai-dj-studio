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
      shared: string;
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
    ahead: {
      title: string;
      planned: (title: string, bars: number, how: string) => string;
      changing: (title: string, how: string) => string;
      jumping: (part: string, bars: number, next: string | null) => string;
      choosingPlace: (title: string) => string;
      choosingSong: string;
      loading: string;
      empty: string;
      touch: (name: string) => string;
      asked: string;
      frame: (bars: number) => string;
      now: string;
      nowHint: string;
      end: string;
      endHint: string;
      stay: string;
      stayHint: string;
      again: string;
      toChorus: string;
      againOff: string;
      againHint: string;
      other: string;
      otherHint: string;
    };
    parts: {
      atBar: string;
      atBarHint: string;
      atEnd: string;
      atEndHint: string;
      stripHint: string;
      bars: (n: number) => string;
      length: (n: number) => string;
      guess: string;
      none: string;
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
      shared: 'One booth, everyone hears it',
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
    ahead: {
      title: 'What the DJ does next',
      planned: (title, bars, how) =>
        `Next is ${title}. The change begins ${bars === 0 ? 'now' : bars === 1 ? 'in 1 bar' : `in ${bars} bars`}${how ? `, ${how}` : ''}.`,
      changing: (title, how) => `Changing to ${title} now${how ? `, ${how}` : ''}.`,
      jumping: (part, bars, next) =>
        `${part} comes ${bars === 1 ? 'in 1 bar' : `in ${bars} bars`}.${next ? ` After that, ${next}.` : ''}`,
      choosingPlace: (title) => `Next is ${title}. The DJ is choosing where to change.`,
      choosingSong: 'The DJ is choosing the next song.',
      loading: 'Getting the next song ready',
      empty: 'The next song will stand here',
      touch: (name) => `On the way: ${name}.`,
      asked: 'As you asked',
      frame: (bars) => (bars === 1 ? 'Change · 1 bar' : `Change · ${bars} bars`),
      now: 'Change now',
      nowHint: 'Into the next song from the next bar',
      end: 'Change after this part',
      endHint: 'The old song leaves when the part that is playing ends',
      stay: 'Stay a bit longer',
      stayHint: 'Leave one part later than planned, 16 bars at most in a long part',
      again: 'Chorus once more',
      toChorus: 'On to the chorus',
      againOff: 'Call the chorus off',
      againHint: 'When the part that is playing ends',
      other: 'Another song next',
      otherHint: 'The next song goes back to the queue and the DJ picks another',
    },
    parts: {
      atBar: 'Next bar',
      atBarHint: 'A pad jumps on the next bar line',
      atEnd: 'When this part ends',
      atEndHint: 'A pad waits until the part that is playing is over',
      stripHint: 'click to jump on the next bar, Shift to wait for the end of this part',
      bars: (n) => (n === 1 ? '1 bar' : `${n} bars`),
      length: (n) => (n === 1 ? '1 bar' : `${n} bars`),
      guess: 'Guessed from how loud the song is. Analyse it in Prep Lab for the exact parts.',
      none: 'No parts found in this song. It needs a steady beat.',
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
      shared: 'Tek kabin, herkes aynısını duyar',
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
    ahead: {
      title: 'DJ’in sıradaki hamlesi',
      planned: (title, bars, how) =>
        `Sırada ${title}. Geçiş ${bars === 0 ? 'şimdi' : `${bars} ölçü sonra`} başlıyor${how ? `, ${how}` : ''}.`,
      changing: (title, how) => `Şimdi ${title} şarkısına geçiyor${how ? `, ${how}` : ''}.`,
      jumping: (part, bars, next) => `${bars} ölçü sonra ${part} geliyor.${next ? ` Ondan sonra sırada ${next}.` : ''}`,
      choosingPlace: (title) => `Sırada ${title}. DJ geçiş yerini seçiyor.`,
      choosingSong: 'DJ sıradaki şarkıyı seçiyor.',
      loading: 'Sıradaki şarkı hazırlanıyor',
      empty: 'Sıradaki şarkı burada görünecek',
      touch: (name) => `Yolda: ${name}.`,
      asked: 'Senin isteğin',
      frame: (bars) => `Geçiş · ${bars} ölçü`,
      now: 'Şimdi geç',
      nowHint: 'Bir sonraki ölçüden başlayarak sıradaki şarkıya geçer',
      end: 'Bu bölüm bitince geç',
      endHint: 'Çalan bölüm bitince eski şarkı çıkar',
      stay: 'Biraz daha kalsın',
      stayHint: 'Planlanandan bir bölüm sonra geçer, uzun bölümde en çok 16 ölçü uzar',
      again: 'Nakaratı bir daha çal',
      toChorus: 'Nakarata atla',
      againOff: 'Nakarattan vazgeç',
      againHint: 'Çalan bölüm bitince',
      other: 'Sıradakini değiştir',
      otherHint: 'Sıradaki şarkı kuyruğa döner, DJ başka birini seçer',
    },
    parts: {
      atBar: 'Sonraki ölçüde',
      atBarHint: 'Tuş, bir sonraki ölçü başında atlar',
      atEnd: 'Bu bölüm bitince',
      atEndHint: 'Tuş, çalan bölümün bitmesini bekler',
      stripHint: 'tıkla: sonraki ölçüde atlar, Shift ile: bu bölüm bitince',
      bars: (n) => `${n} ölçü sonra`,
      length: (n) => `${n} ölçü`,
      guess: 'Şarkının yüksekliğinden tahmin edildi. Kesin bölümler için Hazırlık Lab’da incele.',
      none: 'Bu şarkıda bölüm bulunamadı. Düzenli bir vuruş gerekiyor.',
    },
  },
};
