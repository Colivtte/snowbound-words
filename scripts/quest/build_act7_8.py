#!/usr/bin/env python3
"""Build Act VII (To a Dawn Unstained) & Act VIII (The World She Loves)
quest JSON assets from official EN + CHS dialogue data (gi.yatta.moe),
match against Word Atlas vocabulary, append to public/quests/index.json,
and rebuild public/quests/word-occurrences.json across all quests.
"""

from __future__ import annotations

import collections
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRATCH = Path(r"C:\Users\32552\.gemini\antigravity\brain\7bcc88fd-0f2a-4d5d-be6f-d39b4534bc07\scratch")
OUT_DIR = ROOT / "public" / "quests"

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_quest import build_vocab_matcher, match_words_in_text  # noqa: E402


QUEST_META = [
    # Act VII: To a Dawn Unstained (第七章 · 第七幕 · 致无垢的黎明)
    {
        "cid": 1706,
        "subKey": "0",
        "id": "a-parting-gift",
        "act": "act7",
        "linePrefix": "apg",
        "titleEn": "A Parting Gift",
        "titleZh": "临别赠礼",
        "chapterEn": "Chapter VII · Act VII: To a Dawn Unstained (Part 1)",
        "chapterZh": "第七章 · 第七幕 · 致无垢的黎明",
        "version": "7.3",
        "category": "archon",
        "categoryLabel": "魔神任务 · 第七幕",
        "region": "至冬 · 至冬堡 / 凝露镇 / 旧基捷城",
        "descriptionZh": "四十二日之期将至，你重返至冬宫与女皇安娜丝塔夏、「丑角」及莱茵多特商议破局之法，并奔赴至冬前线与「公子」、「仆人」等人并肩抵御圣土化兽潮。",
        "descriptionEn": "With the 42-day deadline almost upon you, return to Snezhnograd to meet Anastasya and defend the front lines alongside Tartaglia and Arlecchino.",
        "sourceUrl": "https://genshin-impact.fandom.com/wiki/A_Parting_Gift",
    },
    {
        "cid": 1706,
        "subKey": "1",
        "id": "the-end-draws-near",
        "act": "act7",
        "linePrefix": "tedn",
        "titleEn": "The End Draws Near",
        "titleZh": "终末渐近",
        "chapterEn": "Chapter VII · Act VII: To a Dawn Unstained (Part 2)",
        "chapterZh": "第七章 · 第七幕 · 致无垢的黎明",
        "version": "7.3",
        "category": "archon",
        "categoryLabel": "魔神任务 · 第七幕",
        "region": "至冬 · 军械宫 / 至冬宫",
        "descriptionZh": "圣土化步步紧逼，军械宫「槲寄生计划」分秒必争。在火神之心尚未寻回的绝境下，冰之女皇安娜丝塔夏做出了足以震动整个提瓦特的最终抉择。",
        "descriptionEn": "As the Hallowing closes in and Project Mistilteinn races against time, Anastasya makes an irreversible final decision to buy Teyvat a chance.",
        "sourceUrl": "https://genshin-impact.fandom.com/wiki/The_End_Draws_Near",
    },
    # Act VIII: The World She Loves (第七章 · 第八幕 · 她所眷爱的世界)
    {
        "cid": 1707,
        "subKey": "0",
        "id": "grief",
        "act": "act8",
        "linePrefix": "grf",
        "titleEn": "Grief",
        "titleZh": "哀思",
        "chapterEn": "Chapter VII · Act VIII: The World She Loves (Part 1)",
        "chapterZh": "第七章 · 第八幕 · 她所眷爱的世界",
        "version": "7.3",
        "category": "archon",
        "categoryLabel": "魔神任务 · 第八幕",
        "region": "至冬 · 军械宫 / 至冬堡 / 至冬宫",
        "descriptionZh": "冰之女皇以自我牺牲冻结了圣土化的蔓延。悲痛笼罩至冬堡，你与米提亚、「丑角」、莲娜及达妮卡道别过往，在女皇留下的线索中继续寻找火神之心。",
        "descriptionEn": "The Tsaritsa has sacrificed herself to freeze the spread of Holy Soil. Through Snezhnograd's grief, you follow the clues she left behind.",
        "sourceUrl": "https://genshin-impact.fandom.com/wiki/Grief",
    },
    {
        "cid": 1707,
        "subKey": "1",
        "id": "the-continuation-of-fate",
        "act": "act8",
        "linePrefix": "tcof",
        "titleEn": "The Continuation of Fate",
        "titleZh": "命运的续写",
        "chapterEn": "Chapter VII · Act VIII: The World She Loves (Part 2)",
        "chapterZh": "第七章 · 第八幕 · 她所眷爱的世界",
        "version": "7.3",
        "category": "archon",
        "categoryLabel": "魔神任务 · 第八幕",
        "region": "至冬 · 至冬宫 / 圣土化前线",
        "descriptionZh": "重返至冬宫地下与前线营地，与「木偶」并肩完成机关试炼并出席至冬宫朝会，各国与愚人众汇聚合力，为最终决战做最后的准备。",
        "descriptionEn": "Return to the front lines with Sandrone, attend the court assembly at Zapolyarny Palace, and prepare alongside all allies for the final battle.",
        "sourceUrl": "https://genshin-impact.fandom.com/wiki/The_Continuation_of_Fate",
    },
    {
        "cid": 1707,
        "subKey": "2",
        "id": "beneath-the-pale-stars-radiance",
        "act": "act8",
        "linePrefix": "btpsr",
        "titleEn": "Beneath the Pale Star's Radiance",
        "titleZh": "于苍星的照耀之下",
        "chapterEn": "Chapter VII · Act VIII: The World She Loves (Part 3)",
        "chapterZh": "第七章 · 第八幕 · 她所眷爱的世界",
        "version": "7.3",
        "category": "archon",
        "categoryLabel": "魔神任务 · 第八幕",
        "region": "至冬 · 天空岛 / 至冬宫",
        "descriptionZh": "决战打响，众人击溃永恒超验统辖矩阵，直面「天理」并与久违的血亲展开终极对话，在苍星照耀下迎来至冬篇的落幕与崭新黎明。",
        "descriptionEn": "Confront the Matrix of Eternally Transcendent Algorithms, speak with the Heavenly Principles and your sibling, and witness the dawn of a new chapter.",
        "sourceUrl": "https://genshin-impact.fandom.com/wiki/Beneath_the_Pale_Star%27s_Radiance",
    },
]

ROLE_ZH_FIX = {
    "旅人": "旅行者",
}


def clean_game_text(raw: str | None, is_zh: bool) -> str:
    if not raw:
        return ""
    s = raw
    # Strip ruby annotations {RUBY#[D]...}
    s = re.sub(r"\{RUBY#[^}]*\}", "", s)
    # Strip color tags
    s = re.sub(r"</?color[^>]*>", "", s)
    # Resolve paired gender tags: #{M#A}{F#B} or {M#A}{F#B} -> A; {F#B}{M#A} -> A
    s = re.sub(r"#?\{M#([^}]*)\}\s*#?\{F#[^}]*\}", r"\1", s)
    s = re.sub(r"#?\{F#[^}]*\}\s*#?\{M#([^}]*)\}", r"\1", s)
    # Resolve any standalone #{M#A} or {F#B}
    s = re.sub(r"#?\{[MF]#([^}]*)\}", r"\1", s)
    # Resolve nickname
    nick = "旅行者" if is_zh else "Traveler"
    s = re.sub(r"#?\{NICKNAME\}", nick, s)
    # Strip any remaining layout tags
    s = re.sub(r"\{LAYOUT_[^#]+#([^}]*)\}", r"\1", s)
    s = s.replace("\\n", " ").replace("\n", " ")
    s = re.sub(r"\s{2,}", " ", s).strip()
    return s


def walk_task_items(items_en: dict, items_zh: dict, init_id) -> list[dict]:
    """Walk dialogue DAG from initDialog in clean reading order without duplicating converged nodes."""
    if not items_en:
        return []
    ordered_keys: list[str] = []
    visited: set[str] = set()

    def dfs(node_key: str):
        if node_key in visited or node_key not in items_en:
            return
        visited.add(node_key)
        ordered_keys.append(node_key)
        it = items_en[node_key]
        for t in it.get("text") or []:
            nxt = t.get("next")
            if nxt is not None:
                dfs(str(nxt))
                # Also check player-choice node suffix if present
                if f"{nxt}-player" in items_en:
                    dfs(f"{nxt}-player")

    if init_id is not None:
        dfs(str(init_id))
        if f"{init_id}-player" in items_en:
            dfs(f"{init_id}-player")

    # Append any remaining unvisited items in natural ID order (optional branches)
    for k in items_en.keys():
        if k not in visited:
            dfs(k)

    out: list[dict] = []
    for k in ordered_keys:
        it_en = items_en[k]
        it_zh = items_zh.get(k, {})
        typ = it_en.get("type")
        is_black = bool(it_en.get("isBlackScreen"))
        role_en = (it_en.get("role") or "").strip()
        role_zh = (it_zh.get("role") or "").strip()
        role_zh = ROLE_ZH_FIX.get(role_zh, role_zh)
        texts_en = it_en.get("text") or []
        texts_zh = it_zh.get("text") or []

        if typ == "MultiDialog":
            for i, te in enumerate(texts_en):
                en_s = clean_game_text(te.get("text"), is_zh=False)
                zh_s = clean_game_text(texts_zh[i].get("text") if i < len(texts_zh) else "", is_zh=True)
                if not en_s:
                    continue
                out.append({
                    "kind": "choice",
                    "speakerEn": role_en or "Traveler",
                    "speakerZh": role_zh or "旅行者",
                    "en": en_s,
                    "zh": zh_s,
                })
        else:
            for i, te in enumerate(texts_en):
                en_s = clean_game_text(te.get("text"), is_zh=False)
                zh_s = clean_game_text(texts_zh[i].get("text") if i < len(texts_zh) else "", is_zh=True)
                if not en_s:
                    continue
                kind = "narration" if (is_black or not role_en) else "dialogue"
                out.append({
                    "kind": kind,
                    "speakerEn": role_en if kind == "dialogue" else "",
                    "speakerZh": role_zh if kind == "dialogue" else "",
                    "en": en_s,
                    "zh": zh_s,
                })
    return out


def build_quest_payload(meta: dict, yatta_en: dict, yatta_chs: dict, word_to_ref: dict) -> dict:
    sub_en = yatta_en["data"]["storyList"][meta["subKey"]]
    sub_zh = yatta_chs["data"]["storyList"][meta["subKey"]]
    st_en = sub_en["story"]
    st_zh = sub_zh["story"]

    # Extract raw steps with non-empty lines
    raw_steps: list[dict] = []
    for sk in st_en.keys():
        sv_en = st_en[sk]
        sv_zh = st_zh.get(sk, {})
        td_en = sv_en.get("taskData") or []
        td_zh = sv_zh.get("taskData") or []
        lines: list[dict] = []
        for idx, td in enumerate(td_en):
            tz = td_zh[idx] if idx < len(td_zh) else {}
            lines.extend(walk_task_items(td.get("items") or {}, tz.get("items") or {}, td.get("initDialog")))
        if not lines:
            continue
        t_en = clean_game_text(sv_en.get("title"), is_zh=False) or meta["titleEn"]
        t_zh = clean_game_text(sv_zh.get("title"), is_zh=True) or meta["titleZh"]
        raw_steps.append({"titleEn": t_en, "titleZh": t_zh, "lines": lines})

    # Merge consecutive steps with the same titleEn, AND merge tiny battlefield filler steps (<= 3 lines with generic title)
    merged: list[dict] = []
    for st in raw_steps:
        if merged and merged[-1]["titleEn"] == st["titleEn"]:
            merged[-1]["lines"].extend(st["lines"])
        elif merged and len(st["lines"]) <= 3 and st["titleEn"].startswith("Gather battlefield intelligence"):
            merged[-1]["lines"].extend(st["lines"])
        else:
            merged.append({"titleEn": st["titleEn"], "titleZh": st["titleZh"], "lines": list(st["lines"])})

    # If still > 18 steps (like a-parting-gift's battlefield sequence), fold adjacent small steps (<= 6 lines) together
    if len(merged) > 18:
        compact: list[dict] = []
        for st in merged:
            if compact and len(st["lines"]) <= 6 and len(compact[-1]["lines"]) <= 28:
                compact[-1]["lines"].extend(st["lines"])
            else:
                compact.append(st)
        merged = compact

    # Deduplicate within each step & match words
    prefix = meta["linePrefix"]
    steps_out: list[dict] = []
    vocab_counter: collections.Counter[str] = collections.Counter()
    char_counter: collections.Counter[tuple[str, str]] = collections.Counter()
    tot_lines = 0
    tot_aligned = 0

    for s_idx, st in enumerate(merged, start=1):
        seen_in_step: set[tuple[str, str]] = set()
        lines_out: list[dict] = []
        l_num = 0
        for raw_l in st["lines"]:
            dedup_key = (raw_l["speakerEn"].lower(), raw_l["en"].strip().lower())
            if dedup_key in seen_in_step:
                continue
            seen_in_step.add(dedup_key)
            l_num += 1
            lid = f"{prefix}_{s_idx:02d}_{l_num:03d}"
            raw_words = match_words_in_text(raw_l["en"], word_to_ref)
            words = [
                {
                    "id": wm["wordId"],
                    "surface": wm["surface"],
                    "start": wm["start"],
                    "end": wm["end"],
                    "cefr": wm["cefr"],
                }
                for wm in raw_words
            ]
            for wm in words:
                vocab_counter[wm["id"]] += 1
            if raw_l["kind"] == "dialogue" and raw_l["speakerEn"]:
                char_counter[(raw_l["speakerEn"], raw_l["speakerZh"] or raw_l["speakerEn"])] += 1
            if raw_l["zh"]:
                tot_aligned += 1
            tot_lines += 1
            lines_out.append({
                "id": lid,
                "kind": raw_l["kind"],
                "speakerEn": raw_l["speakerEn"],
                "speakerZh": raw_l["speakerZh"],
                "en": raw_l["en"],
                "zh": raw_l["zh"],
                "audioUrl": None,
                "words": words,
            })
        steps_out.append({
            "index": s_idx,
            "titleEn": st["titleEn"],
            "titleZh": st["titleZh"],
            "voicedCount": 0,
            "lines": lines_out,
        })

    # Top characters ordered by line count (deduped by speakerEn)
    seen_spk: set[str] = set()
    characters = []
    for (en_name, zh_name), _ in char_counter.most_common():
        if en_name in seen_spk:
            continue
        seen_spk.add(en_name)
        characters.append({"en": en_name, "zh": zh_name})

    vocab = [{"id": wid, "count": cnt} for wid, cnt in vocab_counter.most_common()]

    return {
        "id": meta["id"],
        "act": meta["act"],
        "titleEn": meta["titleEn"],
        "titleZh": meta["titleZh"],
        "chapterEn": meta["chapterEn"],
        "chapterZh": meta["chapterZh"],
        "version": meta["version"],
        "category": meta["category"],
        "categoryLabel": meta["categoryLabel"],
        "region": meta["region"],
        "descriptionZh": meta["descriptionZh"],
        "descriptionEn": meta["descriptionEn"],
        "sourceUrl": meta["sourceUrl"],
        "characters": characters,
        "vocab": vocab,
        "stats": {
            "steps": len(steps_out),
            "lines": tot_lines,
            "voiced": 0,
            "alignedZh": tot_aligned,
            "uniqueWords": len(vocab),
        },
        "steps": steps_out,
    }


def main():
    word_to_ref = build_vocab_matcher(ROOT / "public" / "atlas" / "index.json")
    yatta_cache = {}
    for cid in (1706, 1707):
        yatta_cache[(cid, "en")] = json.loads((SCRATCH / f"yatta_{cid}_en.json").read_text(encoding="utf-8"))
        yatta_cache[(cid, "chs")] = json.loads((SCRATCH / f"yatta_{cid}_chs.json").read_text(encoding="utf-8"))

    # Load existing index.json and preserve existing non-act7/act8 quests cleanly
    index_path = OUT_DIR / "index.json"
    existing_index = json.loads(index_path.read_text(encoding="utf-8"))
    new_ids = {m["id"] for m in QUEST_META}
    summaries = [q for q in existing_index["quests"] if q["id"] not in new_ids]

    for meta in QUEST_META:
        payload = build_quest_payload(
            meta,
            yatta_cache[(meta["cid"], "en")],
            yatta_cache[(meta["cid"], "chs")],
            word_to_ref,
        )
        (OUT_DIR / f"{payload['id']}.json").write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        summaries.append({
            "id": payload["id"],
            "act": payload["act"],
            "titleEn": payload["titleEn"],
            "titleZh": payload["titleZh"],
            "chapterEn": payload["chapterEn"],
            "chapterZh": payload["chapterZh"],
            "version": payload["version"],
            "category": payload["category"],
            "categoryLabel": payload["categoryLabel"],
            "region": payload["region"],
            "descriptionZh": payload["descriptionZh"],
            "characters": payload["characters"][:12],
            "stats": payload["stats"],
        })
        st = payload["stats"]
        print(
            f"[{payload['act']}][{payload['id']:34s}] steps={st['steps']:2d} lines={st['lines']:3d} "
            f"alignedZh={st['alignedZh']:3d} ({st['alignedZh']/max(1,st['lines'])*100:5.1f}%) "
            f"uniqueWords={st['uniqueWords']:3d}"
        )

    index_path.write_text(
        json.dumps({"version": 2, "quests": summaries}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    # Rebuild word-occurrences.json across ALL quests in index order (voiced occurrences first per word!)
    word_occurrences: dict[str, list[dict]] = {}
    for summary in summaries:
        qd = json.loads((OUT_DIR / f"{summary['id']}.json").read_text(encoding="utf-8"))
        for step in qd["steps"]:
            for line in step["lines"]:
                if not line.get("words"):
                    continue
                seen_in_line: set[str] = set()
                for wm in line["words"]:
                    wid = wm["id"]
                    if wid in seen_in_line:
                        continue
                    seen_in_line.add(wid)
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

    # Sort each word's occurrences so voiced lines (Act V & VI) always surface ahead of unvoiced lines
    for wid, arr in word_occurrences.items():
        arr.sort(key=lambda x: (0 if x.get("audioUrl") else 1))

    (OUT_DIR / "word-occurrences.json").write_text(
        json.dumps(word_occurrences, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(f"\n=== ALL {len(summaries)} QUESTS BUILT ===")
    print(f"Total unique Word-Atlas entries linked: {len(word_occurrences)}")


if __name__ == "__main__":
    main()
