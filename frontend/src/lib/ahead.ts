import type { DeckState } from '../api/types';
import type { UiLang } from '../i18n';

/** How the DJ gets from one song into the next, as the end of a sentence. Keys: the booth's styles, Real DJ's routines, and
 *  "made_..." for the changes it prepares as sound. */
const HOW: Record<string, [string, string]> = {
  blend: ['the basses trading places', 'baslar yer değiştirecek'],
  fade: ['softly', 'yumuşak bir geçiş olacak'],
  filter: ['through a filter sweep', 'ses süzülerek geçecek'],
  echo: ['the old song ringing out in an echo', 'eski şarkı yankıyla bitecek'],
  cut: ['cut on the beat', 'tam vuruşta kesilecek'],
  brake: ['stopping the record', 'plak durdurulacak'],
  spinback: ['spinning the record back', 'plak geri çevrilecek'],
  stem_swap: ['instrument by instrument', 'çalgılar sırayla değişecek'],
  acapella: ['the old voice over the new music', 'eski vokal yeni müziğin üstünde kalacak'],
  drum_bridge: ['over the drums', 'davullar üzerinden geçecek'],
  mashup: ['both songs together for a while', 'iki şarkı bir süre birlikte çalacak'],
  loop_roll: ['a loop that gets faster and faster', 'giderek hızlanan bir döngüyle geçecek'],
  top: ['the new song from its first line', 'yeni şarkı en başından girecek'],
  guitar_ride: ['carried by the guitar', 'gitar iki şarkıyı bağlayacak'],
  trade: ['the two songs trading lines', 'iki şarkı sırayla söyleyecek'],
  tease: ['with a taste of the new song first', 'önce yeni şarkıdan bir tadımlık gelecek'],
  borrow: ['a groove from a third song in between', 'araya başka bir şarkının ritmi girecek'],
  custom: ['with the mix saved for these two', 'bu iki şarkı için kaydedilen geçişle'],
  made_word: ['the last words over the new song', 'son sözler yeni şarkının üstüne düşecek'],
  made_chop: ['chopped into the next song', 'eski şarkı parçalanıp yenisine karışacak'],
  made_again: ['the last word again and again', 'son söz tekrar tekrar gelecek'],
  made_sink: ['sinking under water', 'eski şarkı suya batar gibi gidecek'],
  made_beat: ['the new drums first', 'önce yeni davullar girecek'],
  made_strip: ['both songs down to almost nothing', 'iki şarkı da iyice azalıp yeniden açılacak'],
  made_long: ['the new song coming from far away', 'yeni şarkı uzaktan yaklaşacak'],
};

/** The DJ's touches inside a song, as the booth names them. */
const TOUCHES_TR: Record<string, string> = {
  'half-time drums': 'yarı hızda davul',
  'chopped build': 'parçalanan yükseliş',
  'chopped music': 'parçalanan müzik',
  'long strip': 'uzun sadeleşme',
  'under water': 'su altı',
  'voice alone': 'yalnız vokal',
  'a breath': 'kısa bir nefes',
  'phone voice': 'telefon sesi',
  backwards: 'geriye çalma',
  'left, right, middle': 'sol, sağ, orta',
  'rise from the water': 'sudan çıkış',
  'the last word again': 'son söz bir daha',
  'the last word, faster and faster': 'son söz, gittikçe hızlı',
  'the last word, higher each time': 'son söz, gittikçe tiz',
  'the last word, left and right': 'son söz, sağda solda',
  'another singer over it': 'başka bir şarkıcı',
  'the big break': 'büyük duruş',
  'another singer answers': 'başka bir şarkıcının cevabı',
  'its best line, ahead of time': 'en güzel sözü erkenden',
  'the next song announces itself': 'sıradaki şarkıdan bir işaret',
  'another band under the voice': 'vokalin altında başka bir grup',
  'the wrong chorus first': 'önce yanlış nakarat',
};

export const howItChanges = (move: string, lang: UiLang) => HOW[move]?.[lang === 'tr' ? 1 : 0] ?? '';
export const moveName = (name: string, lang: UiLang) => (lang === 'tr' ? TOUCHES_TR[name] ?? name : name);

/** Whole bars of the song on `deck` from second `from` until second `to`. */
export const barsUntil = (deck: DeckState, from: number, to: number) =>
  deck.bpm ? Math.max(0, Math.ceil(((to - from) * deck.bpm) / 240 - 0.05)) : 0;
