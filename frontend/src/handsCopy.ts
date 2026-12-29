import type { AddPart, GridDrum, HandSound } from './api/types';
import type { UiLang } from './i18n';

interface HandsCopy {
  title: string;
  intro: string;
  notSplit: string;
  stop: string;
  volume: string;
  volumeHint: string;
  now: string;
  nowHint: string;
  late: string;
  lateHint: string;
  loop: string;
  loopHint: string;
  beats: (n: number) => string;
  part: string;
  partSub: string;
  unknown: string;
  add: string;
  addHint: string;
  noFit: string;
  searching: string;
  otherOf: (what: string) => string;
  adds: Record<AddPart, string>;
  roll: string;
  rollHint: string;
  fill: string;
  fillHint: string;
  sizes: Record<string, string>;
  echo: string;
  echoHint: string;
  echoLateHint: string;
  sounds: Record<HandSound, string>;
  more: { tune: string; pads: string; grid: string; route: string };
  tuneHint: string;
  tuneOf: (word: string | null, song: string | null) => string;
  catch: string;
  catchOther: string;
  catchHint: string;
  notes: string[];
  keep: string;
  keepOff: string;
  keepHint: string;
  undo: string;
  clear: string;
  singerRests: string;
  noteAt: (note: string, beat: number) => string;
  ideas: string;
  ideasHint: string;
  next: (title: string) => string;
  why: Record<string, string>;
  saveAsk: string;
  saveFirst: string;
  record: string;
  recordEnd: string;
  upload: string;
  mySound: string;
  noMic: string;
  oneShot: string;
  deleteOf: (name: string) => string;
  deleteAsk: (name: string) => string;
  gridOn: string;
  gridOff: string;
  presets: Record<string, string>;
  alone: string;
  drums: Record<GridDrum, string>;
  stepOf: (drum: string, n: number) => string;
  routeHint: string;
  earlier: string;
  later: string;
  takeOut: string;
}

export const HANDS_COPY: Record<UiLang, HandsCopy> = {
  en: {
    title: 'Join in',
    intro: 'Everything lands on the beat. Leave it alone and the DJ carries on.',
    notSplit: 'This song’s voice and drums are not separated yet, so only the whole song can be used.',
    stop: 'Let go of everything',
    volume: 'Level',
    volumeHint: 'How loud the sounds you add are',
    now: 'Right away',
    nowHint: 'A pad works on the next beat or bar',
    late: 'When this part ends',
    lateHint: 'A pad waits for the end of the part that is playing',
    loop: 'Loop',
    loopHint: 'press again to go on',
    beats: (n) => (n === 1 ? 'beat' : 'beats'),
    part: 'This part',
    partSub: 'start to end',
    unknown: 'parts not known',
    add: 'Add from another song',
    addHint: 'press again to take it off',
    noFit: 'nothing fits',
    searching: 'looking…',
    otherOf: (what) => `${what}: another song`,
    adds: { drums: 'Drums', bass: 'Bass', guitar: 'Guitar', piano: 'Piano', vocals: 'Voice' },
    roll: 'Hold to repeat',
    rollHint: 'the song runs on beneath',
    fill: 'Speed up into the end',
    fillHint: 'repeats faster and faster until the part is over',
    sizes: { '0.25': 'fast', '0.5': 'medium', '1': 'slow' },
    echo: 'Out with an echo',
    echoHint: 'comes back by itself on a bar',
    echoLateHint: 'the last words ring into the next part',
    sounds: { vocals: 'Voice', drums: 'Drums', music: 'Music', all: 'All' },
    more: { tune: 'Play the voice as notes', pads: 'My loops and sounds', grid: 'My own beat', route: 'Order of the parts' },
    saveAsk: 'Keep the loop that is playing:',
    saveFirst: 'Switch a loop on above to keep it here.',
    record: 'Record a sound',
    recordEnd: 'Done',
    upload: 'Add a sound file',
    mySound: 'My sound',
    noMic: 'The microphone could not be used.',
    oneShot: 'plays once',
    deleteOf: (name) => `Delete ${name}`,
    deleteAsk: (name) => `Delete “${name}” for everyone?`,
    gridOn: 'Start the beat',
    gridOff: 'Stop the beat',
    presets: { straight: 'Straight', trap: 'Trap', reggaeton: 'Reggaeton', break: 'Break' },
    alone: 'Silence the song’s own drums',
    drums: { kick: 'Kick', clap: 'Clap', hat: 'Hat', tom: 'Tom' },
    stepOf: (drum, n) => `${drum}, step ${n}`,
    tuneHint: 'Catches a word somebody just held and puts it on eight notes of this song. No pad is wrong.',
    tuneOf: (word, song) => (word ? `“${word}”` : 'A sung note') + (song ? `, from ${song}` : ''),
    catch: 'Catch a word',
    catchOther: 'Catch another word',
    catchHint: 'The clearest note somebody held in the last bars',
    notes: ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
    keep: 'Keep what I play going round',
    keepOff: 'Stop the round',
    keepHint: 'What you play repeats every two bars. Press a note below to take it out.',
    undo: 'Undo the last one',
    clear: 'Clear',
    singerRests: 'Silence the singer meanwhile',
    noteAt: (note, beat) => `${note} on beat ${beat}, take it out`,
    ideas: 'Would go well next',
    ideasHint: 'pick one and the DJ mixes into it',
    next: (title) => `Play ${title} next`,
    why: {
      asked: 'somebody asked for it',
      mix: 'a mix for these two is ready',
      tempo: 'same speed',
      close: 'nearly the same speed',
      key: 'same key',
      near: 'keys go together',
      alike: 'sounds alike',
      up: 'lifts the mood',
      down: 'calms things down',
      other: 'a change of scene',
      unknown: 'not analysed yet',
    },
    routeHint: 'Add parts in the order you want. The first one comes when the part that is playing ends.',
    earlier: 'Earlier',
    later: 'Later',
    takeOut: 'Take out',
  },
  tr: {
    title: 'Sen de karış',
    intro: 'Her şey vuruşa oturur. Dokunmazsan DJ kendi bildiği gibi devam eder.',
    notSplit: 'Bu şarkının vokali ve davulu henüz ayrılmadı, şimdilik yalnız “Hepsi” çalışır.',
    stop: 'Hepsini bırak',
    volume: 'Ses',
    volumeHint: 'Eklediğin seslerin yüksekliği',
    now: 'Hemen',
    nowHint: 'Tuş, sonraki vuruşta ya da ölçüde çalışır',
    late: 'Bu bölüm bitince',
    lateHint: 'Tuş, çalan bölümün sonunu bekler',
    loop: 'Döndür',
    loopHint: 'bir daha basınca devam eder',
    beats: () => 'vuruş',
    part: 'Bu bölüm',
    partSub: 'baştan sona',
    unknown: 'bölümler bilinmiyor',
    add: 'Başka şarkıdan ekle',
    addHint: 'bir daha basınca çıkar',
    noFit: 'uyan yok',
    searching: 'aranıyor…',
    otherOf: (what) => `${what}: başka şarkıdan`,
    adds: { drums: 'Davul', bass: 'Bas', guitar: 'Gitar', piano: 'Piyano', vocals: 'Vokal' },
    roll: 'Basılı tut, tekrarlasın',
    rollHint: 'bırakınca şarkı yerinden devam eder',
    fill: 'Hızlanarak bitir',
    fillHint: 'bölüm bitene kadar gittikçe hızlı tekrarlar',
    sizes: { '0.25': 'hızlı', '0.5': 'orta', '1': 'yavaş' },
    echo: 'Yankıyla çıkar',
    echoHint: 'ölçü başında kendisi geri gelir',
    echoLateHint: 'son sözler sonraki bölüme yankılanır',
    sounds: { vocals: 'Vokal', drums: 'Davul', music: 'Müzik', all: 'Hepsi' },
    more: { tune: 'Vokali notalardan çal', pads: 'Loop’larım ve seslerim', grid: 'Kendi ritmim', route: 'Bölümlerin sırası' },
    saveAsk: 'Dönen parçayı sakla:',
    saveFirst: 'Saklamak için önce yukarıdan bir parçayı döndür.',
    record: 'Ses kaydet',
    recordEnd: 'Bitti',
    upload: 'Ses dosyası ekle',
    mySound: 'Sesim',
    noMic: 'Mikrofon açılamadı.',
    oneShot: 'bir kez çalar',
    deleteOf: (name) => `Sil: ${name}`,
    deleteAsk: (name) => `“${name}” herkes için silinsin mi?`,
    gridOn: 'Ritmi başlat',
    gridOff: 'Ritmi durdur',
    presets: { straight: 'Düz', trap: 'Trap', reggaeton: 'Reggaeton', break: 'Kırık' },
    alone: 'Şarkının kendi davulu sussun',
    drums: { kick: 'Kick', clap: 'Alkış', hat: 'Zil', tom: 'Tom' },
    stepOf: (drum, n) => `${drum}, ${n}. adım`,
    tuneHint: 'Az önce uzun söylenen bir sözü yakalar, bu şarkının sekiz notasına dizer. Yanlış nota yoktur.',
    tuneOf: (word, song) => (word ? `“${word}”` : 'Söylenen bir nota') + (song ? `, ${song}` : ''),
    catch: 'Bir söz yakala',
    catchOther: 'Başka söz yakala',
    catchHint: 'Son ölçülerde söylenen en net nota',
    notes: ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'],
    keep: 'Çaldığımı döndür',
    keepOff: 'Döndürmeyi bırak',
    keepHint: 'Çaldıkların iki ölçüde bir tekrarlar. Aşağıdaki notaya basarsan silinir.',
    undo: 'Son notayı sil',
    clear: 'Temizle',
    singerRests: 'Bu sırada şarkıcı sussun',
    noteAt: (note, beat) => `${note}, ${beat}. vuruş, sil`,
    ideas: 'Sıraya yakışanlar',
    ideasHint: 'birini seç, DJ ona geçsin',
    next: (title) => `Sıradaki şarkı yap: ${title}`,
    why: {
      asked: 'biri istedi',
      mix: 'bu ikisi için hazır geçiş var',
      tempo: 'aynı hızda',
      close: 'hızı yakın',
      key: 'aynı tonda',
      near: 'tonları uyuyor',
      alike: 'benzer hava',
      up: 'ortamı yükseltir',
      down: 'ortamı sakinleştirir',
      other: 'havayı değiştirir',
      unknown: 'henüz incelenmedi',
    },
    routeHint: 'Bölümleri istediğin sırayla ekle. İlki, çalan bölüm bitince gelir.',
    earlier: 'Öne al',
    later: 'Sona al',
    takeOut: 'Çıkar',
  },
};

/** What the tools answer when they cannot (backend/engine/hands.py), in Turkish. */
const SAID: Record<string, string> = {
  'Nothing is playing.': 'Şu an çalan bir şey yok.',
  'This song has no steady beat.': 'Bu şarkıda düzenli bir vuruş yok.',
  'The change to the next song has begun.': 'Sıradaki şarkıya geçiş başladı, birazdan yine deneyebilirsin.',
  'This song’s parts are not known.': 'Bu şarkının bölümleri bilinmiyor.',
  'This is the song’s last part.': 'Bu, şarkının son bölümü.',
  'This part is nearly over. Press it for right now.': 'Bölüm bitmek üzere. “Hemen”i seçip bas.',
  'This song’s voice and drums are not separated yet.': 'Bu şarkının vokali ve davulu henüz ayrılmadı.',
  'That one is silent just now.': 'O ses şu an şarkıda duyulmuyor, birazdan dene.',
  'That echo is still ringing.': 'O yankı hâlâ sürüyor.',
  'No loop fits this song. Try another part.': 'Bu şarkıya uyan parça yok, başka bir tane dene.',
  'The song changed. Press it again.': 'Şarkı değişti, bir daha bas.',
  'Switch a loop on first.': 'Önce bir parçayı döndür.',
  'That loop is too long to keep.': 'Bu parça saklamak için çok uzun.',
  'There is nothing to hear in that loop.': 'Bu parçada duyulacak bir şey yok.',
  'No room for more pads. Delete one first.': 'Yer kalmadı, önce birini sil.',
  'That pad is gone.': 'O tuş artık yok.',
  'That file has no sound in it.': 'Bu dosyada ses bulunamadı.',
  'That sound is too long.': 'Bu ses çok uzun.',
  'This song has no such part.': 'Bu şarkıda öyle bir bölüm yok.',
  'Nobody held a clear note just now. Try again while somebody sings.': 'Az önce net söylenen bir nota yok. Şarkı söylenirken bir daha dene.',
  'The next song is still being loaded.': 'Sıradaki şarkı hâlâ yükleniyor.',
  'That song is no longer in the queue.': 'Bu şarkı artık sırada değil.',
  'Twelve parts are enough for now.': 'Şimdilik on iki bölüm yeter.',
};

export const inWords = (message: string, lang: UiLang): string =>
  (lang === 'tr' && SAID[message.replace(/'/g, '’')]) || message;
