"""Songs that would go well after the one that is playing, for people to choose from, and why each of them would.

They are ranked the way Real DJ picks (realdj.pick_next: tempo, key, energy, how alike they sound, what the mood station wants), but
without its pinch of chance. ahead.choose() puts one of them on as the next song."""

import math

from . import djbrain
from . import mixer
from . import mixes
from . import realdj
from . import stations

MOST = 6
ALIKE = 0.7                  # djbrain.similarity from which two songs sound alike


def _why(meta, out, sound, ready, asked):
    """What speaks for a song, strongest first, at most two: the booth has the words for them."""
    why = []
    if asked:
        why.append("asked")
    if ready:
        why.append("mix")
    if not meta or not meta.get("bpm"):
        return why or ["unknown"]
    ratio = mixer.tempo_ratio(out.get("live_bpm") or out.get("bpm"), meta["bpm"])
    gap = abs(math.log(ratio)) if ratio else 1.0
    steps = mixer.key_distance(out.get("camelot"), meta.get("camelot")) if out.get("camelot") and meta.get("camelot") else 9
    if gap < 0.025:
        why.append("tempo")
    if steps == 0:
        why.append("key")
    if sound is not None and sound >= ALIKE:
        why.append("alike")
    change = (meta.get("energy") or 0.5) - (out.get("energy") or 0.5)
    if change > 0.12:
        why.append("up")
    elif change < -0.12:
        why.append("down")
    if steps == 1:
        why.append("near")
    if len(why) < 2 and gap <= realdj.TEMPO_MATCH and "tempo" not in why:
        why.append("close")
    return why[:2] or ["other"]


def of(session, m):
    """[{id, title, artist, bpm, camelot, why}], best first, out of the queue. m: the deck that leads."""
    real, out = session.real, dict(m.meta or {}, live_bpm=m.live_bpm())
    if not out.get("bpm"):
        return []
    station = session.station if session.station in stations.STATIONS else None
    centre = stations.STATIONS[station]["energy"] - 0.5 if station else 0.0
    target = realdj.energy_target(real.minutes() if real else 0) * (0.6 if station else 1.0) + (0.2 if station else 0.0) + centre
    target = min(0.95, max(0.1, target + (real.lift if real else 0.0)))
    played = {(h.get("title") or "").lower() for h in session.history[:40]} | {(m.info.get("title") or "").lower()}
    recent = [realdj._artist(h) for h in session.history[:2]] + [realdj._artist(m.info)]
    ready, keys, ranked = mixes.followers(m.info), m.info.get("keys"), []
    for index, item in enumerate(session.crate.items()[:100]):
        name = mixes.song_id(item)
        if not name or (item.get("title") or "").lower() in played:
            continue
        meta = mixer.cache.get(*[k for k in item.get("keys") or [] if k])
        if not meta and item.get("bpm"):
            meta = {k: item.get(k) for k in ("bpm", "camelot", "energy")}
        sound = djbrain.similarity(keys, item.get("keys"))
        score = realdj.score_candidate(meta, out, target, recent) + djbrain.vibe_bonus(sound) + index * 0.004
        score += 0.8 if realdj._artist(item) in recent else 0.0
        score -= realdj.READY_BONUS if name in ready else 0.0
        score += stations.score(item.get("keys"), station) if station else 0.0
        score -= 50 if item.get("next") else 0.0
        ranked.append((score, index, {"id": name, "title": item.get("title"), "artist": item.get("artist") or None,
                                      "bpm": round(meta["bpm"]) if meta and meta.get("bpm") else None, "camelot": (meta or {}).get("camelot"),
                                      "why": _why(meta, out, sound, name in ready, item.get("next"))}))
    return [idea for _score, _index, idea in sorted(ranked, key=lambda r: r[:2])[:MOST]]
