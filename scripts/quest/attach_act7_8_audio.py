#!/usr/bin/env python3
"""Attach resolved Fandom Wiki OGG voiceover URLs to Act VII & Act VIII quest JSONs,
update step voicedCount & index.json, and rebuild word-occurrences.json across all 13 quests.
"""

from __future__ import annotations

import difflib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRATCH = Path(r"C:\Users\32552\.gemini\antigravity\brain\7bcc88fd-0f2a-4d5d-be6f-d39b4534bc07\scratch")
OUT_DIR = ROOT / "public" / "quests"

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_quest import clean_en_wikitext  # noqa: E402

SLUGS = [
    "a-parting-gift",
    "the-end-draws-near",
    "grief",
    "the-continuation-of-fate",
    "beneath-the-pale-stars-radiance",
]


def norm_text(s: str) -> str:
    s = s.lower()
    s = s.replace("…", "...").replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    s = s.replace("—", "-").replace("–", "-")
    s = re.sub(r"\(traveler\)", "traveler", s)
    s = re.sub(r"\b(mr\.|ms\.|mrs\.)\b", "mr", s)
    s = re.sub(r"\b(aether|lumine)\b", "sibling", s)
    s = re.sub(r"\b(brother|sister|sis)\b", "sibling", s)
    s = re.sub(r"[^a-z0-9']+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def extract_fandom_voiced_lines(wt: str, audio_urls: dict[str, str]) -> list[dict]:
    """Extract every voiced dialogue line from Fandom wikitext as (speaker, clean_en, norm, url)."""
    out = []
    for raw_line in wt.splitlines():
        oggs = re.findall(r"\{\{A\|([^|}]+?\.ogg)\}\}", raw_line, re.I)
        if not oggs:
            continue
        # Prefer first resolved audio URL (prefer non-lumine if twin pair exists, matching Aether default POV)
        chosen_url = None
        preferred = [o for o in oggs if "lumine" not in o.lower() and "_heroine_" not in o.lower()]
        for cand in preferred + oggs:
            u = audio_urls.get(cand) or audio_urls.get(cand.replace(" ", "_")) or audio_urls.get(cand.lower())
            if u:
                chosen_url = u
                break
        if not chosen_url:
            continue

        # Strip audio templates & leading wiki list markers
        txt = re.sub(r"\{\{A\|[^}]+\}\}", "", raw_line)
        txt = re.sub(r"^[:*#;\s]+", "", txt).strip()

        speaker = ""
        m_spk = re.match(r"'''([^']+)'''\s*:?\s*(.*)$", txt)
        if m_spk:
            speaker = clean_en_wikitext(m_spk.group(1)).rstrip(":").strip()
            body = m_spk.group(2).strip()
        else:
            body = txt

        clean_body = clean_en_wikitext(body)
        # Resolve {{MC|m=...|f=...}} if any survived
        clean_body = re.sub(r"\s+", " ", clean_body).strip()
        if not clean_body:
            continue
        out.append({
            "speaker": speaker.lower(),
            "en": clean_body,
            "norm": norm_text(clean_body),
            "url": chosen_url,
        })
    return out


def attach_audio_to_quest(slug: str, audio_urls: dict[str, str]):
    en_wt = json.loads((SCRATCH / f"en_{slug}.json").read_text(encoding="utf-8"))["parse"]["wikitext"]["*"]
    fandom_lines = extract_fandom_voiced_lines(en_wt, audio_urls)

    # Index by exact normalized text (queue of URLs to handle rare identical lines in order)
    by_norm: dict[str, list[dict]] = {}
    for fl in fandom_lines:
        by_norm.setdefault(fl["norm"], []).append(fl)

    qpath = OUT_DIR / f"{slug}.json"
    qd = json.loads(qpath.read_text(encoding="utf-8"))

    used_indices: set[int] = set()
    # Map fandom_lines with index for fuzzy pass
    indexed_fl = list(enumerate(fandom_lines))

    matched_exact = 0
    matched_fuzzy = 0
    unmatched_dialogue = []

    # Pass 1: exact normalized text match
    for step in qd["steps"]:
        for line in step["lines"]:
            line["audioUrl"] = None
            if line.get("kind") not in ("dialogue", "narration"):
                continue
            nt = norm_text(line["en"])
            if not nt:
                continue
            cands = by_norm.get(nt)
            if cands:
                # Pick first unused matching speaker, else first unused
                spk = line.get("speakerEn", "").lower()
                picked = None
                for fl in cands:
                    idx = fandom_lines.index(fl)
                    if idx not in used_indices and (not spk or not fl["speaker"] or spk in fl["speaker"] or fl["speaker"] in spk):
                        picked = (idx, fl)
                        break
                if not picked:
                    for fl in cands:
                        idx = fandom_lines.index(fl)
                        if idx not in used_indices:
                            picked = (idx, fl)
                            break
                if not picked:
                    # Allow reuse if exact same line appears in multiple steps (e.g. story recap)
                    picked = (fandom_lines.index(cands[0]), cands[0])
                used_indices.add(picked[0])
                line["audioUrl"] = picked[1]["url"]
                matched_exact += 1

    # Pass 2: fuzzy match for remaining dialogue lines (e.g. slight punctuation / gender pronoun differences)
    remaining_fl = [(idx, fl) for idx, fl in indexed_fl if idx not in used_indices]
    for step in qd["steps"]:
        for line in step["lines"]:
            if line["audioUrl"] is not None or line.get("kind") not in ("dialogue", "narration"):
                continue
            nt = norm_text(line["en"])
            if len(nt) < 4:
                continue
            spk = line.get("speakerEn", "").lower()
            best_score = 0.0
            best_pick = None
            for idx, fl in remaining_fl:
                if idx in used_indices:
                    continue
                if abs(len(fl["norm"]) - len(nt)) > max(25, len(nt) * 0.45):
                    continue
                r = difflib.SequenceMatcher(None, nt, fl["norm"]).ratio()
                if spk and fl["speaker"] and (spk in fl["speaker"] or fl["speaker"] in spk):
                    r_eff = r + 0.04
                else:
                    r_eff = r
                if r >= 0.80 and r_eff > best_score:
                    best_score = r_eff
                    best_pick = (idx, fl, r)
            if best_pick:
                used_indices.add(best_pick[0])
                line["audioUrl"] = best_pick[1]["url"]
                matched_fuzzy += 1
            else:
                if line.get("kind") == "dialogue":
                    unmatched_dialogue.append((step["index"], line["id"], line.get("speakerEn", ""), line["en"][:70]))

    # Recompute step voicedCount and quest stats
    tot_voiced = 0
    for step in qd["steps"]:
        vc = sum(1 for l in step["lines"] if l.get("audioUrl"))
        step["voicedCount"] = vc
        tot_voiced += vc
    qd["stats"]["voiced"] = tot_voiced

    qpath.write_text(json.dumps(qd, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    total_dlg = sum(1 for s in qd["steps"] for l in s["lines"] if l.get("kind") == "dialogue")
    print(
        f"[{slug:32s}] fandom_voiced={len(fandom_lines):3d} | matched={tot_voiced:3d} "
        f"(exact={matched_exact:3d}, fuzzy={matched_fuzzy:2d}) / dialogue={total_dlg:3d} "
        f"({tot_voiced/max(1,total_dlg)*100:5.1f}%) | unmatched_dlg={len(unmatched_dialogue)}"
    )
    if unmatched_dialogue:
        for u in unmatched_dialogue[:6]:
            print(f"    unmatched: step={u[0]} {u[1]} [{u[2]}] {u[3]}")
    return qd["stats"]


def main():
    audio_urls = json.loads((SCRATCH / "audio_urls.json").read_text(encoding="utf-8"))
    updated_stats = {}
    for slug in SLUGS:
        updated_stats[slug] = attach_audio_to_quest(slug, audio_urls)

    # Update index.json stats
    index_path = OUT_DIR / "index.json"
    idx_data = json.loads(index_path.read_text(encoding="utf-8"))
    for q in idx_data["quests"]:
        if q["id"] in updated_stats:
            q["stats"] = updated_stats[q["id"]]
    index_path.write_text(json.dumps(idx_data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Rebuild word-occurrences.json across ALL 13 quests (with newly attached OGG audioUrls!)
    word_occurrences: dict[str, list[dict]] = {}
    total_voiced_all = 0
    total_lines_all = 0
    for summary in idx_data["quests"]:
        qd = json.loads((OUT_DIR / f"{summary['id']}.json").read_text(encoding="utf-8"))
        total_voiced_all += qd["stats"]["voiced"]
        total_lines_all += qd["stats"]["lines"]
        for step in qd["steps"]:
            for line in step["lines"]:
                if not line.get("words"):
                    continue
                seen: set[str] = set()
                for wm in line["words"]:
                    wid = wm["id"]
                    if wid in seen:
                        continue
                    seen.add(wid)
                    word_occurrences.setdefault(wid, []).append({
                        "questId": qd["id"],
                        "questTitleZh": qd["titleZh"],
                        "questTitleEn": qd["titleEn"],
                        "stepIndex": step["index"],
                        "stepTitleZh": step["titleZh"],
                        "lineId": line["id"],
                        "speakerEn": line.get("speakerEn", ""),
                        "speakerZh": line.get("speakerZh", ""),
                        "en": line.get("en", ""),
                        "zh": line.get("zh", ""),
                        "audioUrl": line.get("audioUrl"),
                    })

    for wid, arr in word_occurrences.items():
        arr.sort(key=lambda x: (0 if x.get("audioUrl") else 1))

    (OUT_DIR / "word-occurrences.json").write_text(
        json.dumps(word_occurrences, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    voiced_words = sum(1 for arr in word_occurrences.values() if any(x.get("audioUrl") for x in arr))
    print(f"\n=== ALL 13 QUESTS UPDATED ===")
    print(f"Total lines={total_lines_all}, Total voiced={total_voiced_all}")
    print(f"Unique words={len(word_occurrences)}, Words with real OGG voiceover={voiced_words}")


if __name__ == "__main__":
    main()
