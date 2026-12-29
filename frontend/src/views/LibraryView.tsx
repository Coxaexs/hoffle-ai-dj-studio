import React, { useEffect, useState } from 'react';
import {
  Brain,
  Check,
  Disc,
  FolderPlus,
  ListPlus,
  Mic,
  Music,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { api, formatClock } from '../api/client';
import type { BoothState, LibraryTrack } from '../api/types';
import { at } from '../lib/where';

interface LibraryViewProps {
  booth: BoothState | null;
  targetDeck: 'A' | 'B' | null;
  onClearTargetDeck: () => void;
  onLoadDeck: (deck: 'A' | 'B', trackId: string, play?: boolean) => void;
  onSwitchToBooth: () => void;
  onNotice: (msg: string) => void;
  onAddFilesClick: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  booth,
  targetDeck,
  onClearTargetDeck,
  onLoadDeck,
  onSwitchToBooth,
  onNotice,
  onAddFilesClick,
}) => {
  const [tracks, setTracks] = useState<LibraryTrack[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [station, setStation] = useState<string>('');
  const [stemsOnly, setStemsOnly] = useState(false);
  const [matchDeck, setMatchDeck] = useState<'' | 'A' | 'B'>('');
  const [folderInput, setFolderInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [smartMixes, setSmartMixes] = useState<
    Array<{ name: string; description: string; songs: Array<{ id: string; title: string; bpm?: number; camelot?: string }> }>
  >([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const refresh = async () => {
    setLoading(true);
    try {
      const res = await api.getLibrary({
        q: query,
        station: station || undefined,
        stems_only: stemsOnly,
        match_deck: matchDeck || undefined,
      });
      setTracks(res.tracks);
      setFolders(res.folders);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Failed to load library');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(refresh, 120);
    return () => clearTimeout(t);
  }, [query, station, stemsOnly, matchDeck]);

  const loadSmartMixes = async () => {
    try {
      const res = await api.getSmartMixes();
      setSmartMixes(res.playlists || []);
      if (!res.playlists?.length) {
        onNotice('Analyze at least 2 tracks first (in Prep Lab) to generate automatic harmonic playlists.');
      }
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Could not build smart mixes');
    }
  };

  const addFolder = async (pathOverride?: string) => {
    const path = (pathOverride ?? folderInput).trim();
    if (!path) return;
    setLoading(true);
    try {
      const res = await api.addFolder(path);
      setFolders(res.folders);
      setFolderInput('');
      onNotice(`Scanned folder: +${res.scan.added} new tracks (${res.scan.total} total)`);
      await refresh();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Could not add folder');
    } finally {
      setLoading(false);
    }
  };

  const browseFolderNative = async () => {
    if (window.hoffleDesktop?.openFolder) {
      const chosen = await window.hoffleDesktop.openFolder();
      if (chosen) await addFolder(chosen);
    } else {
      onNotice('Enter a local folder path in the box (or drop audio files directly onto the window).');
    }
  };

  const enqueueSelected = async () => {
    const ids = selected.size > 0 ? Array.from(selected) : tracks.slice(0, 30).map((t) => t.id);
    if (!ids.length) return;
    await api.addToQueue(ids);
    onNotice(`Added ${ids.length} track(s) to the DJ Crate`);
    setSelected(new Set());
  };

  const prepSelected = async (stages: string[]) => {
    const ids = selected.size > 0 ? Array.from(selected) : tracks.map((t) => t.id);
    if (!ids.length) return;
    await api.enqueuePrep(ids, stages);
    onNotice(`Queued ${ids.length} track(s) for ${stages.join(' + ')} in Prep Lab`);
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-4 max-w-[1620px] mx-auto w-full">
      {/* Banner if picking a track for a specific deck */}
      {targetDeck && (
        <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-100 text-xs font-semibold">
          <span>Click any track&apos;s Load button to load it onto Deck {targetDeck}.</span>
          <button onClick={onClearTargetDeck} className="px-2 py-0.5 rounded bg-black/30 hover:bg-black/50">
            Done
          </button>
        </div>
      )}

      {/* Top Row: Folders & Import Controls */}
      <div className="studio-panel rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black tracking-wide text-white flex items-center gap-2">
              <Music className="w-4 h-4 text-amber-400" />
              Local Music Library ({tracks.length} tracks)
            </h2>
            <p className="text-xs text-slate-400">
              Supports MP3, FLAC, OGG, OPUS, WAV, M4A, AAC, AIFF. Plays straight from disk — zero cloud uploads.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onAddFilesClick}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-xs hover:brightness-110 transition"
            >
              <Upload className="w-3.5 h-3.5" /> Add Audio Files
            </button>
            {window.hoffleDesktop?.isElectron && (
              <button
                onClick={browseFolderNative}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs"
              >
                <FolderPlus className="w-3.5 h-3.5 text-cyan-400" /> Add Music Folder
              </button>
            )}
            <button
              onClick={async () => {
                setLoading(true);
                const r = await api.scanLibrary();
                onNotice(`Rescanned: ${r.scan.total} tracks (+${r.scan.added} new)`);
                await refresh();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 font-semibold text-xs border border-white/10"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Rescan
            </button>
          </div>
        </div>

        {/* Folder path input + folder chips */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={folderInput}
            onChange={(e) => setFolderInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addFolder()}
            placeholder="Add folder path (e.g. ~/Music or /home/user/DJ-Crate)..."
            className="flex-1 min-w-[240px] bg-[#080a0f] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
          />
          <button
            onClick={() => addFolder()}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-200"
          >
            Add Folder
          </button>
        </div>

        {folders.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {folders.map((f) => (
              <span
                key={f}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] font-mono text-slate-300"
              >
                {f}
                <button
                  onClick={async () => {
                    const r = await api.removeFolder(f);
                    setFolders(r.folders);
                  }}
                  className="text-slate-500 hover:text-rose-400"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Filters + Batch Actions + Smart Harmonic Mixes */}
      <div className="studio-panel rounded-2xl p-3.5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, artist, album, Camelot key (e.g. 8A)..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#080a0f] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
            />
          </div>

          <select
            value={station}
            onChange={(e) => setStation(e.target.value)}
            className="bg-[#080a0f] border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="">All Moods</option>
            {(booth?.auto.stations || []).map((st) => (
              <option key={st.id} value={st.id}>
                {st.emoji} {st.label}
              </option>
            ))}
          </select>

          <select
            value={matchDeck}
            onChange={(e) => setMatchDeck(e.target.value as '' | 'A' | 'B')}
            className="bg-[#080a0f] border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-cyan-200"
            title="Sort library by harmonic Camelot & BPM compatibility with a live deck"
          >
            <option value="">Sort: Recent</option>
            <option value="A">Harmonic Match: Deck A</option>
            <option value="B">Harmonic Match: Deck B</option>
          </select>

          <button
            onClick={() => setStemsOnly(!stemsOnly)}
            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition ${
              stemsOnly
                ? 'bg-pink-500/20 text-pink-200 border-pink-400/40'
                : 'bg-white/5 text-slate-400 border-white/10'
            }`}
          >
            Stems Only
          </button>

          <button
            onClick={loadSmartMixes}
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 border border-purple-400/35 text-purple-200 text-xs font-bold"
          >
            <Sparkles className="w-3.5 h-3.5" /> Auto Harmonic Playlists
          </button>
        </div>

        {/* Batch action bar */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/5 text-xs">
          <span className="text-slate-400">
            {selected.size > 0 ? `${selected.size} selected` : 'Batch actions (all visible):'}
          </span>
          <button
            onClick={enqueueSelected}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-bold"
          >
            <ListPlus className="w-3.5 h-3.5" /> Queue for AI Set
          </button>
          <button
            onClick={() => prepSelected(['analyze'])}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/30 font-bold"
          >
            <Zap className="w-3.5 h-3.5" /> Analyze BPM / Key / LUFS
          </button>
          <button
            onClick={() => prepSelected(['analyze', 'stems', 'lyrics', 'brain'])}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-pink-500/15 hover:bg-pink-500/25 text-pink-200 border border-pink-500/30 font-bold"
          >
            <Sparkles className="w-3.5 h-3.5" /> Full Prep (Stems + Lyrics + Brain)
          </button>
          {selected.size > 0 && (
            <button onClick={() => setSelected(new Set())} className="text-slate-400 hover:text-white ml-auto">
              Clear selection
            </button>
          )}
        </div>

        {/* Generated Smart Harmonic Playlists */}
        {smartMixes.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-white/5">
            {smartMixes.map((pl) => (
              <div key={pl.name} className="rounded-xl bg-[#090c12] border border-purple-500/25 p-3 flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-purple-200">{pl.name}</span>
                  <span className="text-[10px] font-mono text-slate-400">{pl.songs.length} tracks</span>
                </div>
                <p className="text-[11px] text-slate-400">{pl.description}</p>
                <button
                  onClick={async () => {
                    await api.addToQueue(
                      pl.songs.map((s) => s.id),
                      { clear_first: true },
                    );
                    onNotice(`Loaded "${pl.name}" (${pl.songs.length} tracks) into the DJ Crate!`);
                    onSwitchToBooth();
                  }}
                  className="mt-1 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/35 text-purple-100 text-xs font-bold flex items-center justify-center gap-1"
                >
                  <Play className="w-3 h-3" /> Load Playlist into DJ Booth
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tracks Table */}
      <div className="studio-panel rounded-2xl overflow-hidden">
        {tracks.length === 0 ? (
          <div className="py-16 text-center flex flex-col items-center gap-3 px-4">
            <Disc className="w-10 h-10 text-slate-600" />
            <div className="text-sm font-bold text-slate-200">No audio tracks in your library yet</div>
            <p className="text-xs text-slate-400 max-w-md">
              Drag & drop MP3, FLAC, OGG, or WAV files anywhere into this window, or add a local music folder above to
              start mixing locally!
            </p>
            <button
              onClick={onAddFilesClick}
              className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-black text-xs"
            >
              Add Audio Files
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-black/30 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pl-3 w-8">
                    <input
                      type="checkbox"
                      checked={selected.size === tracks.length && tracks.length > 0}
                      onChange={(e) =>
                        setSelected(e.target.checked ? new Set(tracks.map((t) => t.id)) : new Set())
                      }
                    />
                  </th>
                  <th className="py-2.5 px-2">Track</th>
                  <th className="py-2.5 px-2">Format</th>
                  <th className="py-2.5 px-2">BPM</th>
                  <th className="py-2.5 px-2">Key</th>
                  <th className="py-2.5 px-2">Energy / LUFS</th>
                  <th className="py-2.5 px-2">AI Status</th>
                  <th className="py-2.5 px-2">Time</th>
                  {matchDeck && <th className="py-2.5 px-2">Match</th>}
                  <th className="py-2.5 pr-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {tracks.map((t) => (
                  <tr key={t.id} className="hover:bg-white/[0.04] transition-colors group">
                    <td className="py-2 pl-3">
                      <input
                        type="checkbox"
                        checked={selected.has(t.id)}
                        onChange={() => toggleSelect(t.id)}
                      />
                    </td>
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-2.5 min-w-[200px]">
                        <div className="w-8 h-8 rounded-md bg-white/5 overflow-hidden shrink-0 flex items-center justify-center">
                          {t.thumbnail ? (
                            <img src={at(t.thumbnail)} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <Music className="w-3.5 h-3.5 text-slate-500" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate max-w-[280px]">{t.title}</div>
                          <div className="text-[11px] text-slate-400 truncate max-w-[280px]">
                            {t.artist || t.filename}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2 px-2">
                      <span className="px-1.5 py-0.5 rounded bg-white/5 font-mono text-[10px] uppercase text-slate-300">
                        {t.format}
                      </span>
                    </td>
                    <td className="py-2 px-2 font-mono font-bold text-slate-200">{t.bpm ? t.bpm.toFixed(1) : '—'}</td>
                    <td className="py-2 px-2">
                      {t.camelot ? (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold text-[10px]">
                          {t.camelot}
                        </span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="py-2 px-2 font-mono text-[11px] text-slate-400">
                      {t.energy !== null ? `${Math.round(t.energy * 100)}%` : '—'}
                      {t.lufs !== null && t.lufs !== undefined ? ` · ${t.lufs.toFixed(1)} LUFS` : ''}
                    </td>
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-1">
                        <span
                          title={t.analyzed ? 'BPM/Key analyzed' : 'Not analyzed yet'}
                          className={`p-1 rounded ${
                            t.analyzed ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/5 text-slate-600'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                        <span
                          title={t.has_stems ? (t.has_extra_stems ? '6-Stems ready' : '4-Stems ready') : 'No stems yet'}
                          className={`p-1 rounded ${
                            t.has_stems ? 'bg-pink-500/20 text-pink-300' : 'bg-white/5 text-slate-600'
                          }`}
                        >
                          <Sparkles className="w-3 h-3" />
                        </span>
                        <span
                          title={t.has_words ? 'Word-timed lyrics ready' : t.has_lyrics ? 'Synced lyrics cached' : 'No lyrics'}
                          className={`p-1 rounded ${
                            t.has_words
                              ? 'bg-cyan-500/20 text-cyan-300'
                              : t.has_lyrics
                                ? 'bg-blue-500/15 text-blue-300'
                                : 'bg-white/5 text-slate-600'
                          }`}
                        >
                          <Mic className="w-3 h-3" />
                        </span>
                        <span
                          title={t.has_brain ? 'DJ Brain metadata linked' : 'No brain data'}
                          className={`p-1 rounded ${
                            t.has_brain ? 'bg-purple-500/20 text-purple-300' : 'bg-white/5 text-slate-600'
                          }`}
                        >
                          <Brain className="w-3 h-3" />
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-2 font-mono text-slate-400">{formatClock(t.duration)}</td>
                    {matchDeck && (
                      <td className="py-2 px-2">
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                            (t.compat || 0) >= 85
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : (t.compat || 0) >= 65
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-white/5 text-slate-400'
                          }`}
                        >
                          {t.compat ?? '—'}%
                        </span>
                      </td>
                    )}
                    <td className="py-2 pr-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => {
                            onLoadDeck('A', t.id);
                            onSwitchToBooth();
                          }}
                          className={`px-2 py-1 rounded-lg text-[10px] font-black transition ${
                            targetDeck === 'A'
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-amber-500/15 hover:bg-amber-500/30 text-amber-300'
                          }`}
                        >
                          Deck A
                        </button>
                        <button
                          onClick={() => {
                            onLoadDeck('B', t.id);
                            onSwitchToBooth();
                          }}
                          className={`px-2 py-1 rounded-lg text-[10px] font-black transition ${
                            targetDeck === 'B'
                              ? 'bg-cyan-400 text-slate-950'
                              : 'bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-300'
                          }`}
                        >
                          Deck B
                        </button>
                        <button
                          onClick={async () => {
                            await api.addToQueue([t.id]);
                            onNotice(`Queued "${t.title}"`);
                          }}
                          className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 text-[10px] font-bold"
                          title="Add to queue"
                        >
                          +Q
                        </button>
                        <button
                          onClick={async () => {
                            await api.deleteTrack(t.id);
                            await refresh();
                          }}
                          className="p-1 text-slate-600 hover:text-rose-400"
                          title="Remove from library (does not delete file on disk)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
