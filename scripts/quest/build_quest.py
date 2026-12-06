#!/usr/bin/env python3
"""Parse Genshin Impact quest wikitexts (EN Fandom + ZH BWIKI), align bilingual
dialogue lines, attach resolved voiceover URLs, and match against word-atlas
vocabulary to emit public/quests/ static assets for Act V & Act VI.
"""

from __future__ import annotations

import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRATCH = Path(r"C:\Users\32552\.gemini\antigravity\brain\7bcc88fd-0f2a-4d5d-be6f-d39b4534bc07\scratch")
OUT_DIR = ROOT / "public" / "quests"

SPEAKER_MAP_EN_TO_ZH = {
    "Anastasya": "安娜丝塔夏",
    "Alice": "艾莉丝",
    "Paimon": "派蒙",
    "Dex": "小右",
    "Esoptron": "「光之镜」",
    "Nicole": "尼可",
    "Traveler": "旅行者",
    "Danica": "达妮卡",
    "Pierro": "「丑角」",
    "The Jester": "「丑角」",
    "Pantalone": "「富人」",
    "Regrator": "「富人」",
    "Sandrone": "「木偶」",
    "Marionette": "「木偶」",
    "Tartaglia": "「公子」",
    "Childe": "「公子」",
    "Yelan": "夜兰",
    "Arlecchino": "「仆人」",
    "The Knave": "「仆人」",
    "Kujou Sara": "九条裟罗",
    "Tighnari": "提纳里",
    "Cyno": "赛诺",
    "Amber": "安柏",
    "Charlotte": "夏洛蒂",
    "Gorou": "五郎",
    "Beidou": "北斗",
    "Dahlia": "塔利雅",
    "Mualani": "玛拉妮",
    "Sigewinne": "希格雯",
    "Chasca": "恰斯卡",
    "Mavuika": "玛薇卡",
    "Nahida": "纳西妲",
    "Sangonomiya Kokomi": "珊瑚宫心海",
    "Kokomi": "珊瑚宫心海",
    "Varka": "法尔伽",
    "Venti": "温迪",
    "Ningguang": "凝光",
    "Ei": "影",
    "Raiden Shogun": "影",
    "Zibai": "兹白",
    "Neuvillette": "那维莱特",
    "Zhongli": "钟离",
    "Xianyun": "闲云",
    "Tsaritsa": "冰之女皇",
    "Wenske": "温斯泽",
    "Drina": "德林娜",
    "Lazov": "拉佐夫",
    "Orkin": "奥尔金",
    "Anischka": "亚妮什佳",
    "Ravkov": "拉夫科夫",
    "Grova": "格洛娃",
    "Vesna": "薇斯纳",
    "Schimke": "施密克",
    "Mitya": "米提亚",
    "Khorna": "霍尔娜",
    "Klee": "可莉",
    "Monster Roar": "魔物的吼声",
    # Act VI speakers
    "Ajaw": "阿乔",
    "Akvilina": "阿克维莉娜",
    "Alyosha": "阿罗夏",
    "Ayo": "阿尤",
    "Citlali": "茜特菈莉",
    "Diluc": "迪卢克",
    "Furina": "芙宁娜",
    "Gentilhomme Usher": "乌瑟勋爵",
    "Halder": "哈尔德",
    "Heryshaf": "赫里沙夫",
    "Hiiragi Chisato": "柊千里",
    "Hilichurl": "丘丘人",
    "Iansan": "伊安珊",
    "Ifa": "伊法",
    "Ineffa": "伊涅芙",
    "Jean": "琴",
    "Kachina": "卡齐娜",
    "Kaeya": "凯亚",
    "Kamisato Ayaka": "神里绫华",
    "Kamisato Ayato": "神里绫人",
    "Kinich": "基尼奇",
    "Kujou Kamaji": "九条镰治",
    "Naphis": "纳菲斯",
    "Nilou": "妮露",
    "Noy": "诺伊",
    "Nukvah": "努克瓦",
    "Odette": "奥黛塔",
    "Okhlopkov": "奥赫洛普科夫",
    "Ororon": "欧洛伦",
    "Pacal": "帕加尔",
    "Scarf": "围巾",
    "Takeshi": "毅",
    "Thoma": "托马",
    "Thoth": "图特",
    "Valeriy": "瓦列里",
    "Varesa": "瓦雷莎",
    "Varkin": "瓦尔金",
    "Vodyanitsa": "沃雅妮莎",
    "Voices Upon the Wind": "风中的声音",
    "Xilonen": "希诺宁",
    "Yae Miko": "八重神子",
    "Yohualtecuhtin, Lord of the Night": "夜神",
}

ZH_TO_CANON_SPEAKER = {
    "安娜丝塔夏": "Anastasya",
    "艾莉丝": "Alice",
    "派蒙": "Paimon",
    "小右": "Dex",
    "「光之镜」": "Esoptron",
    "光之镜": "Esoptron",
    "尼可": "Nicole",
    "旅行者": "Traveler",
    "达妮卡": "Danica",
    "「丑角」": "Pierro",
    "皮耶罗": "Pierro",
    "「富人」": "Pantalone",
    "潘塔罗涅": "Pantalone",
    "「木偶」": "Sandrone",
    "桑多涅": "Sandrone",
    "「公子」": "Tartaglia",
    "达达利亚": "Tartaglia",
    "夜兰": "Yelan",
    "「仆人」": "Arlecchino",
    "阿蕾奇诺": "Arlecchino",
    "九条裟罗": "Kujou Sara",
    "提纳里": "Tighnari",
    "赛诺": "Cyno",
    "安柏": "Amber",
    "夏洛蒂": "Charlotte",
    "五郎": "Gorou",
    "北斗": "Beidou",
    "塔利雅": "Dahlia",
    "玛拉妮": "Mualani",
    "希格雯": "Sigewinne",
    "恰斯卡": "Chasca",
    "玛薇卡": "Mavuika",
    "纳西妲": "Nahida",
    "珊瑚宫心海": "Sangonomiya Kokomi",
    "心海": "Sangonomiya Kokomi",
    "法尔伽": "Varka",
    "温迪": "Venti",
    "凝光": "Ningguang",
    "影": "Ei",
    "雷电影": "Ei",
    "兹白": "Zibai",
    "那维莱特": "Neuvillette",
    "钟离": "Zhongli",
    "闲云": "Xianyun",
    "冰之女皇": "Tsaritsa",
    "温斯泽": "Wenske",
    "德林娜": "Drina",
    "拉佐夫": "Lazov",
    "奥尔金": "Orkin",
    "亚妮什佳": "Anischka",
    "拉夫科夫": "Ravkov",
    "格洛娃": "Grova",
    "薇斯纳": "Vesna",
    "施密克": "Schimke",
    "米提亚": "Mitya",
    "霍尔娜": "Khorna",
    "可莉": "Klee",
    "魔物的吼声": "Monster Roar",
    # Act VI
    "阿乔": "Ajaw",
    "阿克维莉娜": "Akvilina",
    "阿罗夏": "Alyosha",
    "阿尤": "Ayo",
    "茜特菈莉": "Citlali",
    "迪卢克": "Diluc",
    "芙宁娜": "Furina",
    "乌瑟勋爵": "Gentilhomme Usher",
    "哈尔德": "Halder",
    "赫里沙夫": "Heryshaf",
    "柊千里": "Hiiragi Chisato",
    "丘丘人": "Hilichurl",
    "伊安珊": "Iansan",
    "伊法": "Ifa",
    "伊涅芙": "Ineffa",
    "琴": "Jean",
    "卡齐娜": "Kachina",
    "凯亚": "Kaeya",
    "神里绫华": "Kamisato Ayaka",
    "神里绫人": "Kamisato Ayato",
    "基尼奇": "Kinich",
    "九条镰治": "Kujou Kamaji",
    "纳菲斯": "Naphis",
    "妮露": "Nilou",
    "诺伊": "Noy",
    "努克瓦": "Nukvah",
    "奥黛塔": "Odette",
    "奥赫洛普科夫": "Okhlopkov",
    "欧洛伦": "Ororon",
    "帕加尔": "Pacal",
    "围巾": "Scarf",
    "毅": "Takeshi",
    "托马": "Thoma",
    "图特": "Thoth",
    "瓦列里": "Valeriy",
    "瓦雷莎": "Varesa",
    "瓦尔金": "Varkin",
    "沃雅妮莎": "Vodyanitsa",
    "风中的声音": "Voices Upon the Wind",
    "希诺宁": "Xilonen",
    "八重神子": "Yae Miko",
    "夜神": "Yohualtecuhtin, Lord of the Night",
}

EN_CANON = {
    "Childe": "Tartaglia",
    "The Jester": "Pierro",
    "The Knave": "Arlecchino",
    "Regrator": "Pantalone",
    "Marionette": "Sandrone",
    "Raiden Shogun": "Ei",
    "Kokomi": "Sangonomiya Kokomi",
}

STOP_WORDS = {
    "a", "an", "the", "and", "or", "but", "if", "so", "as", "at", "by", "for",
    "from", "in", "into", "of", "on", "to", "with", "up", "out", "off", "over",
    "be", "am", "is", "are", "was", "were", "been", "being", "have", "has", "had",
    "do", "does", "did", "will", "would", "shall", "should", "can", "could", "may",
    "might", "must", "i", "me", "my", "mine", "you", "your", "yours", "he", "him",
    "his", "she", "her", "hers", "it", "its", "we", "us", "our", "ours", "they",
    "them", "their", "theirs", "this", "that", "these", "those", "who", "whom",
    "which", "what", "where", "when", "why", "how", "not", "no", "yes", "yeah",
    "oh", "uh", "um", "ah", "well", "just", "very", "too", "also", "then", "than",
    "there", "here", "now", "all", "any", "some", "one", "two", "three", "more",
    "most", "other", "such", "only", "own", "same", "get", "got", "go", "goes",
    "went", "gone", "come", "came", "see", "saw", "seen", "know", "knew", "known",
    "make", "made", "take", "took", "taken", "say", "said", "let", "like", "about",
    "back", "down", "good", "right", "still", "even", "way", "think", "look",
    "want", "give", "use", "find", "tell", "ask", "work", "seem", "feel", "try",
    "leave", "call", "need", "put", "keep", "mean", "sure", "okay", "ok", "huh",
    "hey", "wait", "time", "day", "thing", "man", "world", "life", "hand", "part",
    "people", "much", "many", "really", "actually", "maybe", "don", "doesn",
    "didn", "won", "wouldn", "couldn", "isn", "aren", "wasn", "weren",
    "haven", "hasn", "hadn", "ll", "ve", "re", "m", "s", "t", "d",
}

IRREGULAR_LEMMAS = {
    "arisen": "arise", "arose": "arise", "awoke": "awake", "awoken": "awake",
    "bore": "bear", "borne": "bear", "began": "begin", "begun": "begin",
    "bound": "bind", "bit": "bite", "bitten": "bite", "blew": "blow", "blown": "blow",
    "broke": "break", "broken": "break", "brought": "bring", "built": "build",
    "burnt": "burn", "bought": "buy", "caught": "catch", "chose": "choose",
    "chosen": "choose", "clung": "cling", "dealt": "deal", "dug": "dig",
    "drew": "draw", "drawn": "draw", "dreamt": "dream", "drank": "drink",
    "drunk": "drink", "drove": "drive", "driven": "drive", "ate": "eat",
    "eaten": "eat", "fell": "fall", "fallen": "fall", "fed": "feed", "felt": "feel",
    "fought": "fight", "found": "find", "fled": "flee", "flew": "fly", "flown": "fly",
    "forbade": "forbid", "forbidden": "forbid", "forgot": "forget", "forgotten": "forget",
    "forgave": "forgive", "forgiven": "forgive", "froze": "freeze", "frozen": "freeze",
    "grew": "grow", "grown": "grow", "hung": "hang", "heard": "hear", "hid": "hide",
    "hidden": "hide", "held": "hold", "kept": "keep", "knelt": "kneel", "laid": "lay",
    "led": "lead", "leapt": "leap", "learnt": "learn", "left": "leave", "lent": "lend",
    "lit": "light", "lost": "lose", "meant": "mean", "met": "meet", "paid": "pay",
    "proven": "prove", "ran": "run", "rang": "ring", "rung": "ring", "rose": "rise",
    "risen": "rise", "sought": "seek", "sold": "sell", "sent": "send", "shook": "shake",
    "shaken": "shake", "shone": "shine", "shot": "shoot", "shown": "show",
    "shrank": "shrink", "shrunk": "shrink", "sang": "sing", "sung": "sing",
    "sank": "sink", "sunk": "sink", "sat": "sit", "slept": "sleep", "slid": "slide",
    "spoke": "speak", "spoken": "speak", "spent": "spend", "spun": "spin",
    "stole": "steal", "stolen": "steal", "stuck": "stick", "stung": "sting",
    "stood": "stand", "struck": "strike", "stricken": "strike", "strove": "strive",
    "striven": "strive", "swore": "swear", "sworn": "swear", "swept": "sweep",
    "swam": "swim", "swum": "swim", "swung": "swing", "taught": "teach",
    "tore": "tear", "torn": "tear", "told": "tell", "thought": "think",
    "threw": "throw", "thrown": "throw", "understood": "understand",
    "underwent": "undergo", "undergone": "undergo", "undertook": "undertake",
    "undertaken": "undertake", "upheld": "uphold", "woke": "wake", "woken": "wake",
    "wore": "wear", "worn": "wear", "wove": "weave", "woven": "weave",
    "wept": "weep", "won": "win", "wound": "wind", "withdrew": "withdraw",
    "withdrawn": "withdraw", "withheld": "withhold", "withstood": "withstand",
    "wrote": "write", "written": "write",
    "children": "child", "feet": "foot", "teeth": "tooth", "mice": "mouse",
    "geese": "goose", "lives": "life", "knives": "knife", "wolves": "wolf",
    "shelves": "shelf", "thieves": "thief", "halves": "half", "leaves": "leaf",
    "phenomena": "phenomenon", "criteria": "criterion", "analyses": "analysis",
    "crises": "crisis", "hypotheses": "hypothesis", "theses": "thesis",
    "better": "good", "best": "good", "worse": "bad", "worst": "bad",
    "further": "far", "furthest": "far", "elder": "old", "eldest": "old",
}


def clean_en_wikitext(text: str) -> str:
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)

    def repl_sic(m: re.Match) -> str:
        inner = m.group(1)
        exp = re.search(r"expected=([^|}]+)", inner)
        if exp:
            return exp.group(1).strip()
        return inner.split("|")[0]

    text = re.sub(r"\{\{sic\|(.*?)\}\}", repl_sic, text)

    def repl_mc(m: re.Match) -> str:
        parts = [p.strip() for p in m.group(1).split("|")]
        vals = []
        for p in parts:
            if "=" in p:
                k, v = p.split("=", 1)
                if k.strip() in ("m", "f"):
                    vals.append(v.strip())
            elif p:
                vals.append(p)
        return "/".join(vals[:2]) if vals else "sibling"

    text = re.sub(r"\{\{MC\|([^}]+)\}\}", repl_mc, text)
    text = re.sub(r"\{\{Traveler\}\}", "Traveler", text)
    text = re.sub(r"\{\{[Cc]olor\|[^|}]+\|([^}]+)\}\}", r"\1", text)
    text = re.sub(r"\{\{tt\|([^|}]+)\|[^}]+\}\}", r"\1", text)
    text = re.sub(r"\{\{Ruby\|([^|}]+)\|[^}]+\}\}", r"\1", text)
    text = re.sub(r"\{\{Enemy\|([^|}]+)[^}]*\}\}", r"\1", text)
    text = re.sub(r"\{\{[^}]+\}\}", "", text)
    text = re.sub(r"\[\[[^|\]]+\|([^\]]+)\]\]", r"\1", text)
    text = re.sub(r"\[\[([^\]]+)\]\]", r"\1", text)
    text = text.replace("'''", "").replace("''", "")
    text = html.unescape(text)
    text = text.replace("\u2014", " — ").replace("  —  ", " — ")
    text = re.sub(r"\s+", " ", text).strip()
    return text


def clean_zh_wikitext(text: str) -> str:
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    text = re.sub(r"\{\{颜色\|[^|}]+\|([^}]+)\}\}", r"\1", text)
    text = re.sub(r"\{\{黑幕\|([^}]+)\}\}", r"\1", text)
    text = re.sub(r"\{\{注音\|([^|}]+)\|[^}]+\}\}", r"\1", text)
    text = re.sub(r"\[\[[^|\]]+\|([^\]]+)\]\]", r"\1", text)
    text = re.sub(r"\[\[([^\]]+)\]\]", r"\1", text)
    text = text.replace("'''", "").replace("''", "")
    text = text.rstrip("}")
    text = html.unescape(text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def parse_en_dialogue(wt: str, audio_urls: dict[str, str]):
    start = wt.find("==Dialogue==")
    end = wt.find("==Soundtracks==")
    if end == -1:
        end = wt.find("==Other Languages==")
    if end == -1:
        end = len(wt)
    dlg = wt[start:end]

    sections = []
    cur_header = "Opening"
    cur_lines = []

    for raw in dlg.splitlines():
        line = raw.strip()
        if not line or line.startswith("{{Dialogue Start") or line.startswith("{{Dialogue End") or line.startswith("==Dialogue=="):
            continue
        if line.startswith("{{Quest Description"):
            continue
        if line.startswith(";") and not line.startswith(":;"):
            if cur_lines:
                sections.append({"header": cur_header, "lines": cur_lines})
                cur_lines = []
            cur_header = clean_en_wikitext(line.lstrip(";").strip("() "))
            continue
        if line.startswith("{{Black Screen|"):
            m = re.match(r"\{\{Black Screen\|(.*)\}\}", line)
            if m:
                cur_lines.append({
                    "kind": "narration",
                    "speaker": "",
                    "en": clean_en_wikitext(m.group(1)),
                    "audioFile": None,
                    "audioUrl": None,
                })
            continue
        if re.match(r"^:+;?\(", line):
            stage = clean_en_wikitext(re.sub(r"^:+;?", "", line).strip("() "))
            if stage:
                cur_lines.append({
                    "kind": "stage",
                    "speaker": "",
                    "en": stage,
                    "audioFile": None,
                    "audioUrl": None,
                })
            continue
        if "{{DIcon" in line:
            choice_text = re.sub(r"^:+", "", line)
            choice_text = re.sub(r"\{\{DIcon[^}]*\}\}", "", choice_text)
            choice_text = clean_en_wikitext(choice_text)
            if choice_text:
                cur_lines.append({
                    "kind": "choice",
                    "speaker": "Traveler",
                    "en": choice_text,
                    "audioFile": None,
                    "audioUrl": None,
                })
            continue

        audio_m = re.search(r"\{\{A\|([^}|]+)", line)
        audio_file = audio_m.group(1).strip() if audio_m else None
        audio_url = audio_urls.get(audio_file.lower()) if audio_file else None
        if not audio_url and audio_file:
            audio_url = audio_urls.get(audio_file.lower().replace("_", " "))

        body = re.sub(r"^:+", "", line)
        body = re.sub(r"\{\{A\|[^}]+\}\}\s*", "", body)
        sp_m = re.match(r"'''([^']+?):'''\s*(.*)", body)
        if not sp_m:
            sp_m = re.match(r"'''([^']+?)'''\s*:\s*(.*)", body)
        if sp_m:
            speaker = clean_en_wikitext(sp_m.group(1)).strip()
            text = clean_en_wikitext(sp_m.group(2))
            if text:
                cur_lines.append({
                    "kind": "dialogue",
                    "speaker": speaker,
                    "en": text,
                    "audioFile": audio_file,
                    "audioUrl": audio_url,
                })
    if cur_lines:
        sections.append({"header": cur_header, "lines": cur_lines})
    return sections


def parse_zh_dialogue(wt: str):
    start = wt.find("==任务剧情==")
    dlg = wt[start:] if start != -1 else wt
    sections = []
    cur_title = "开场"
    cur_lines = []

    in_choice = False
    for raw in dlg.splitlines():
        line = raw.strip()
        if not line or line.startswith("==任务剧情==") or line == "-----":
            continue
        if line.startswith("{{折叠框"):
            continue
        if line == "}}" and not in_choice:
            continue
        if line.startswith("===") and line.endswith("==="):
            if cur_lines:
                sections.append({"title": cur_title, "lines": cur_lines})
                cur_lines = []
            cur_title = line.strip("= ").strip()
            continue
        if line.startswith("{{剧情选项"):
            if line.endswith("}}"):
                for m in re.finditer(r"\|选项\d+\s*=\s*([^|}]+)", line):
                    txt = clean_zh_wikitext(m.group(1))
                    if txt:
                        cur_lines.append({"kind": "choice", "speaker": "Traveler", "speakerZh": "旅行者", "zh": txt})
                continue
            in_choice = True
            continue
        if in_choice:
            if line.startswith("}}"):
                in_choice = False
                continue
            m = re.match(r"\|选项\d+\s*=\s*(.*)", line)
            if m:
                txt = clean_zh_wikitext(m.group(1))
                if txt:
                    cur_lines.append({"kind": "choice", "speaker": "Traveler", "speakerZh": "旅行者", "zh": txt})
            continue
        if line.startswith("::{{颜色|描述|") or line.startswith("{{颜色|描述|"):
            txt = clean_zh_wikitext(line.lstrip(":"))
            if txt:
                cur_lines.append({"kind": "narration", "speaker": "", "speakerZh": "", "zh": txt})
            continue
        if line.startswith("*") or line.startswith(":*"):
            body = line.lstrip(":*").strip()
            m = re.match(r"^([^：:]{1,20})[：:]\s*(.*)", body)
            if not m:
                m = re.match(r"^(「[^」]{1,10}」)\s*(.*)", body)
            if m:
                sp_zh = clean_zh_wikitext(m.group(1))
                txt = clean_zh_wikitext(m.group(2))
                canon = ZH_TO_CANON_SPEAKER.get(sp_zh, sp_zh)
                if txt:
                    cur_lines.append({"kind": "dialogue", "speaker": canon, "speakerZh": sp_zh, "zh": txt})
    if cur_lines:
        sections.append({"title": cur_title, "lines": cur_lines})
    return sections


def align_lines_dp(en_lines: list[dict], zh_lines: list[dict]):
    en_idx = [i for i, l in enumerate(en_lines) if l["kind"] in ("dialogue", "choice", "narration")]
    zh_idx = [i for i, l in enumerate(zh_lines) if l["kind"] in ("dialogue", "choice", "narration")]
    n, m = len(en_idx), len(zh_idx)
    if n == 0 or m == 0:
        return {}

    def score(a: dict, b: dict) -> int:
        if a["kind"] == b["kind"]:
            if a["kind"] == "dialogue":
                sa = EN_CANON.get(a["speaker"], a["speaker"])
                sb = EN_CANON.get(b["speaker"], b["speaker"])
                return 6 if sa == sb else -2
            return 4
        if {a["kind"], b["kind"]} == {"dialogue", "choice"} and a["speaker"] == "Traveler":
            return 2
        return -4

    dp = [[0] * (m + 1) for _ in range(n + 1)]
    bt = [[0] * (m + 1) for _ in range(n + 1)]
    gap = -3
    for i in range(1, n + 1):
        dp[i][0] = i * gap
        bt[i][0] = 2
    for j in range(1, m + 1):
        dp[0][j] = j * gap
        bt[0][j] = 3

    for i in range(1, n + 1):
        ea = en_lines[en_idx[i - 1]]
        for j in range(1, m + 1):
            zb = zh_lines[zh_idx[j - 1]]
            s_diag = dp[i - 1][j - 1] + score(ea, zb)
            s_up = dp[i - 1][j] + gap
            s_left = dp[i][j - 1] + gap
            best = max(s_diag, s_up, s_left)
            dp[i][j] = best
            if best == s_diag:
                bt[i][j] = 1
            elif best == s_up:
                bt[i][j] = 2
            else:
                bt[i][j] = 3

    mapping = {}
    i, j = n, m
    while i > 0 and j > 0:
        if bt[i][j] == 1:
            ea = en_lines[en_idx[i - 1]]
            zb = zh_lines[zh_idx[j - 1]]
            if score(ea, zb) > 0:
                mapping[en_idx[i - 1]] = zh_lines[zh_idx[j - 1]]
            i -= 1
            j -= 1
        elif bt[i][j] == 2:
            i -= 1
        else:
            j -= 1
    return mapping


def build_vocab_matcher(index_path: Path):
    data = json.loads(index_path.read_text(encoding="utf-8"))
    word_to_ref = {}
    for row in data["words"]:
        wid, w, zh, ipa, cefr, topic, media = row
        wl = w.lower()
        if " " not in wl and wl not in STOP_WORDS:
            if wl not in word_to_ref or cefr > word_to_ref[wl]["cefr"]:
                word_to_ref[wl] = {"id": wid, "word": w, "zh": zh, "cefr": cefr}
    return word_to_ref


def lemmatize_candidates(token: str) -> list[str]:
    t = token.lower()
    cands = [t]
    if t in IRREGULAR_LEMMAS:
        cands.append(IRREGULAR_LEMMAS[t])
    if len(t) > 4:
        if t.endswith("ies") or t.endswith("ied"):
            cands.append(t[:-3] + "y")
        if t.endswith("ing"):
            base = t[:-3]
            cands.append(base)
            cands.append(base + "e")
            if len(base) >= 2 and base[-1] == base[-2]:
                cands.append(base[:-1])
        if t.endswith("ed"):
            base = t[:-2]
            cands.append(base)
            cands.append(base + "e")
            if len(base) >= 2 and base[-1] == base[-2]:
                cands.append(base[:-1])
        if t.endswith("es"):
            cands.append(t[:-2])
            cands.append(t[:-1])
        if t.endswith("s") and not t.endswith("ss"):
            cands.append(t[:-1])
        if t.endswith("er"):
            cands.append(t[:-2])
            cands.append(t[:-1])
            if len(t) > 5 and t[-3] == t[-4]:
                cands.append(t[:-3])
        if t.endswith("est"):
            cands.append(t[:-3])
            cands.append(t[:-2])
        if t.endswith("ly"):
            cands.append(t[:-2])
            if t.endswith("ily"):
                cands.append(t[:-3] + "y")
    return cands


def match_words_in_text(text: str, word_to_ref: dict[str, dict]):
    matches = []
    for m in re.finditer(r"[A-Za-z]+(?:-[A-Za-z]+)?", text):
        tok = m.group(0)
        tl = tok.lower()
        if len(tl) < 3 or tl in STOP_WORDS:
            continue
        hit = None
        for cand in lemmatize_candidates(tl):
            if cand in STOP_WORDS:
                hit = None
                break
            if cand in word_to_ref:
                hit = word_to_ref[cand]
                break
        if hit:
            matches.append({
                "wordId": hit["id"],
                "word": hit["word"],
                "surface": tok,
                "start": m.start(),
                "end": m.end(),
                "cefr": hit["cefr"],
            })
    return matches


def compile_quest(
    meta: dict,
    en_sections: list[dict],
    zh_sections: list[dict],
    step_defs: list[tuple[str, str, list[int], list[int] | list[str]]],
    word_to_ref: dict[str, dict],
    word_occurrences: dict[str, list[dict]],
    manual_zh: dict[str, list[str]] | None = None,
):
    zh_by_title = {s["title"]: s["lines"] for s in zh_sections}

    def collect_en(indices: list[int]) -> list[dict]:
        out = []
        for idx in indices:
            if idx < len(en_sections):
                out.extend(en_sections[idx]["lines"])
        return out

    def collect_zh(refs: list[int] | list[str]) -> list[dict]:
        out = []
        for r in refs:
            if isinstance(r, int):
                if r < len(zh_sections):
                    out.extend(zh_sections[r]["lines"])
            else:
                out.extend(zh_by_title.get(r, []))
        return out

    steps_out = []
    quest_vocab_counts: dict[str, int] = {}
    total_lines = 0
    total_voiced = 0
    total_aligned = 0
    all_speakers = []
    prefix = meta["linePrefix"]

    zh_patch_path = ROOT / "scripts" / "quest" / "zh_fallback_patch.json"
    zh_patch = json.loads(zh_patch_path.read_text(encoding="utf-8")) if zh_patch_path.exists() else {}

    for s_idx, (title_en, title_zh, en_idxs, zh_refs) in enumerate(step_defs, start=1):
        en_lines = collect_en(en_idxs)
        manual_list: list[str] | None = None
        if manual_zh is not None:
            manual_list = []
            for idx in en_idxs:
                manual_list.extend(manual_zh.get(str(idx), []))
            aligned = {}
        else:
            zh_lines = collect_zh(zh_refs)
            aligned = align_lines_dp(en_lines, zh_lines)

        lines_out = []
        for l_idx, el in enumerate(en_lines, start=1):
            zh_hit = aligned.get(l_idx - 1)
            line_id = f"{prefix}_{s_idx:02d}_{l_idx:03d}"
            sp_en = el["speaker"]
            sp_zh = (
                zh_hit["speakerZh"]
                if zh_hit and zh_hit.get("speakerZh")
                else SPEAKER_MAP_EN_TO_ZH.get(sp_en, sp_en)
            )
            if manual_list is not None and (l_idx - 1) < len(manual_list):
                zh_text = manual_list[l_idx - 1]
            else:
                zh_text = zh_hit["zh"] if zh_hit else ""
            if not zh_text and line_id in zh_patch:
                zh_text = zh_patch[line_id]
            if zh_text:
                total_aligned += 1
            if sp_en and sp_en not in all_speakers:
                all_speakers.append(sp_en)

            matches = (
                match_words_in_text(el["en"], word_to_ref)
                if el["kind"] in ("dialogue", "choice", "narration")
                else []
            )
            for m in matches:
                wid = m["wordId"]
                quest_vocab_counts[wid] = quest_vocab_counts.get(wid, 0) + 1
                occ_list = word_occurrences.setdefault(wid, [])
                if len(occ_list) < 10 and not any(o["lineId"] == line_id for o in occ_list):
                    occ_list.append({
                        "questId": meta["id"],
                        "questTitleZh": meta["titleZh"],
                        "questTitleEn": meta["titleEn"],
                        "stepIndex": s_idx,
                        "stepTitleZh": title_zh,
                        "lineId": line_id,
                        "speakerEn": sp_en,
                        "speakerZh": sp_zh,
                        "en": el["en"],
                        "zh": zh_text,
                        "audioUrl": el["audioUrl"],
                    })

            if el["audioUrl"]:
                total_voiced += 1
            total_lines += 1

            lines_out.append({
                "id": line_id,
                "kind": el["kind"],
                "speakerEn": sp_en,
                "speakerZh": sp_zh,
                "en": el["en"],
                "zh": zh_text,
                "audioUrl": el["audioUrl"],
                "words": [
                    {
                        "id": m["wordId"],
                        "surface": m["surface"],
                        "start": m["start"],
                        "end": m["end"],
                        "cefr": m["cefr"],
                    }
                    for m in matches
                ],
            })

        steps_out.append({
            "index": s_idx,
            "titleEn": title_en,
            "titleZh": title_zh,
            "voicedCount": sum(1 for x in lines_out if x["audioUrl"]),
            "lines": lines_out,
        })

    vocab_list = sorted(quest_vocab_counts.items(), key=lambda kv: (-kv[1], kv[0]))

    payload = {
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
        "characters": [{"en": sp, "zh": SPEAKER_MAP_EN_TO_ZH.get(sp, sp)} for sp in all_speakers],
        "stats": {
            "steps": len(steps_out),
            "lines": total_lines,
            "voiced": total_voiced,
            "alignedZh": total_aligned,
            "uniqueWords": len(vocab_list),
        },
        "vocab": [{"id": wid, "count": cnt} for wid, cnt in vocab_list],
        "steps": steps_out,
    }
    return payload


def load_en(fname: str, audio_urls: dict[str, str]):
    wt = json.loads((SCRATCH / fname).read_text(encoding="utf-8"))["parse"]["wikitext"]["*"]
    return parse_en_dialogue(wt, audio_urls)


def load_zh(fname: str):
    wt = json.loads((SCRATCH / fname).read_text(encoding="utf-8"))["parse"]["wikitext"]["*"]
    return parse_zh_dialogue(wt)


def find_en(sections: list[dict], substr: str) -> list[int]:
    return [i for i, s in enumerate(sections) if substr.lower() in s["header"].lower()]


def main():
    audio_urls = json.loads((SCRATCH / "audio_urls.json").read_text(encoding="utf-8"))
    word_to_ref = build_vocab_matcher(ROOT / "public" / "atlas" / "index.json")
    word_occurrences: dict[str, list[dict]] = {}
    payloads = []

    # ============== ACT V: Hour of Ruin (第七章 · 第五幕 · 坏灭肇始之时) ==============

    # 1. Like Melting Snow
    payloads.append(
        compile_quest(
            {
                "id": "like-melting-snow",
                "act": "act5",
                "linePrefix": "lms",
                "titleEn": "Like Melting Snow",
                "titleZh": "如同消融的积雪",
                "chapterEn": "Chapter VII · Act V: Hour of Ruin (Part 1)",
                "chapterZh": "第七章 · 第五幕 · 坏灭肇始之时",
                "version": "7.2",
                "category": "archon",
                "categoryLabel": "魔神任务 · 第五幕",
                "region": "至冬 · 至冬堡 / 贝洛沃迪港",
                "descriptionZh": "判罚之钉出现异动，似乎在预示着新的危机到来……旅行者前往贝洛沃迪港前线调查「圣土化」灾变，并返回至冬宫与女皇及故友商议对策。",
                "descriptionEn": "Unusual activity from the Nail of Retribution seems to herald a new crisis... Go discuss countermeasures with the Tsaritsa.",
                "sourceUrl": "https://genshin-impact.fandom.com/wiki/Like_Melting_Snow",
            },
            load_en("en_lms.json", audio_urls),
            load_zh("zh_lms.json"),
            [
                ("Go to Snezhnograd", "前往至冬堡 · 判罚之钉异动", [0, 1, 2, 3, 4, 5], ["前往至冬堡"]),
                ("Take the Train to Port Belovodye", "乘坐火车前往贝洛沃迪", [6], ["乘坐火车前往贝洛沃迪"]),
                ("Head to the Front Lines", "到前线查看情况", [7], ["到前线查看情况"]),
                ("Defeat the Monsters Pouring In", "击败涌出的魔物", [8, 9], ["击败涌出的魔物"]),
                ("Talk to Vesna", "与薇斯纳对话", [10, 11], ["与薇斯纳对话"]),
                ("Report to the Tsaritsa", "将情报告知女皇", [12], ["将情报告知女皇"]),
                ("Return to Zapolyarny Palace", "返回至冬宫", [13], ["返回至冬宫"]),
                ("Talk to Everyone in the Conference Room", "与众人交谈 · 艾莉丝与尼可来访", [14, 15], ["与众人交谈"]),
            ],
            word_to_ref,
            word_occurrences,
        )
    )

    # 2. A Step Toward the Future
    en_astf = load_en("en_quest.json", audio_urls)
    payloads.append(
        compile_quest(
            {
                "id": "a-step-toward-the-future",
                "act": "act5",
                "linePrefix": "astf",
                "titleEn": "A Step Toward the Future",
                "titleZh": "迈向未来的一步",
                "chapterEn": "Chapter VII · Act V: Hour of Ruin (Part 2)",
                "chapterZh": "第七章 · 第五幕 · 坏灭肇始之时",
                "version": "7.2",
                "category": "archon",
                "categoryLabel": "魔神任务 · 第五幕",
                "region": "至冬 · 空之神殿 / 至冬宫",
                "descriptionZh": "艾莉丝与尼可抵达至冬，带来了更多关于圣土化的信息。众人前往空之神殿通过「光之镜」寻找阻止圣土化的方法，并召开提瓦特七国会议……",
                "descriptionEn": "Alice and Nicole have arrived in Snezhnaya with more information regarding the Holy Soil phenomenon. Still, putting an end to it calls for further research and inquiry...",
                "sourceUrl": "https://genshin-impact.fandom.com/wiki/A_Step_Toward_the_Future",
            },
            en_astf,
            load_zh("zh_quest.json"),
            [
                ("Talk to Nicole and Alice", "与尼可、艾莉丝对话", [0, 1], ["与尼可、艾莉丝对话"]),
                ("Go to the Mysterious Space", "前往神秘空间 · 光之镜", [2], ["前往神秘空间"]),
                ("Find and Collect the Runes (0/6)", "寻找并收集符文", [3, 4, 5, 6], ["寻找并收集符文"]),
                ("Talk to Esoptron", "与光之镜对话", [7], ["与光之镜对话"]),
                ("Return to Zapolyarny Palace", "返回至冬宫", [8], ["返回至冬宫"]),
                ("Leave Palace & Meet Tartaglia", "离开至冬宫 · 偶遇达达利亚", [9, 10, 11], ["离开至冬宫", "等待到几天后", "前往至冬宫"]),
                ("Summit Prelude — Talk to Chasca", "七国会议前 · 与恰斯卡对话", find_en(en_astf, "chasca"), ["与恰斯卡对话"]),
                ("Summit Prelude — Sigewinne & Mualani", "七国会议前 · 听希格雯和玛拉妮聊天", find_en(en_astf, "sigewinne"), ["听希格雯和玛拉妮聊天"]),
                ("Summit Prelude — Talk to Dahlia", "七国会议前 · 与塔利雅对话", find_en(en_astf, "dahlia"), ["与塔利雅对话"]),
                ("Summit Prelude — Beidou & Gorou", "七国会议前 · 听北斗和五郎聊天", find_en(en_astf, "beidou"), ["听北斗和五郎聊天"]),
                ("Summit Prelude — Talk to Charlotte", "七国会议前 · 与夏洛蒂对话", find_en(en_astf, "charlotte"), ["与夏洛蒂对话"]),
                ("Summit Prelude — Cyno, Tighnari & Amber", "七国会议前 · 与赛诺、提纳里对话", find_en(en_astf, "cyno"), ["与赛诺、提纳里对话"]),
                ("Summit Prelude — Talk to Kujou Sara", "七国会议前 · 与九条裟罗对话", find_en(en_astf, "kujou sara"), ["与九条裟罗对话"]),
                ("Summit Prelude — Arlecchino & Yelan", "七国会议前 · 与阿蕾奇诺、夜兰对话", find_en(en_astf, "arlecchino"), ["与阿蕾奇诺、夜兰对话"]),
                ("The Seven Nations Summit", "等待会议结果 · 会议结束", [i for i in range(len(en_astf)) if i >= max(find_en(en_astf, "arlecchino") or [0]) + 1], ["等待会议结果", "会议结束"]),
            ],
            word_to_ref,
            word_occurrences,
        )
    )

    # ============== ACT VI: A Yesterday Sent From Beyond (第七章 · 第六幕 · 寄自彼岸的昨日) ==============

    # 3. Trial of the Usurper
    payloads.append(
        compile_quest(
            {
                "id": "trial-of-the-usurper",
                "act": "act6",
                "linePrefix": "totu",
                "titleEn": "Trial of the Usurper",
                "titleZh": "僭越者的试炼",
                "chapterEn": "Chapter VII · Act VI: A Yesterday Sent From Beyond",
                "chapterZh": "第七章 · 第六幕 · 寄自彼岸的昨日",
                "version": "7.2",
                "category": "archon",
                "categoryLabel": "魔神任务 · 第六幕",
                "region": "至冬 · 至冬宫",
                "descriptionZh": "各国齐心迎战圣土化危机。旅行者与瓦列里、米提亚及古老妖精领主诺伊交换情报，并见证女皇以「爱」之权能化解至冬疫病、完成试炼的全过程。",
                "descriptionEn": "As the nations unite against the Hallowing, the Traveler shares intel in Zapolyarny Palace and learns how the Tsaritsa faced Snezhnaya's Trial of Usurpation.",
                "sourceUrl": "https://genshin-impact.fandom.com/wiki/Trial_of_the_Usurper",
            },
            load_en("en_trial-of-the-usurper.json", audio_urls),
            load_zh("zh_trial-of-the-usurper.json"),
            [
                ("Learn About Teyvat's Situation from Valeriy", "向瓦列里了解提瓦特各处的情况", [0], [0]),
                ("Return to Zapolyarny Palace", "回到至冬宫分享与更新情报", [1, 2], [1]),
                ("Catch Up with Allies & Meet Noy", "与同伴们交谈 · 结识妖精领主诺伊", [3, 4], [2]),
                ("Flashback: The Tsaritsa Meets Noy", "得知女皇与诺伊的会面", [5], [3]),
                ("Visiting the Quarantine Zone", "得知女皇一行人去探望病患", [6], [4]),
                ("The Tsaritsa's Authority of Love", "知晓女皇的权能", [7], [5]),
                ("Snezhnaya's Trial of Usurpation", "知晓女皇如何解决试炼", [8], [6]),
                ("Convergence of Six Nails & Talk to Anastasya", "见证试炼引起的结果 · 与女皇交谈", [9], [7, 8]),
            ],
            word_to_ref,
            word_occurrences,
        )
    )

    # 4. Wind and Freedom
    payloads.append(
        compile_quest(
            {
                "id": "wind-and-freedom",
                "act": "act6",
                "linePrefix": "waf",
                "titleEn": "Wind and Freedom",
                "titleZh": "风和自由",
                "chapterEn": "Chapter VII · Act VI: A Yesterday Sent From Beyond",
                "chapterZh": "第七章 · 第六幕 · 寄自彼岸的昨日",
                "version": "7.2",
                "category": "archon",
                "categoryLabel": "魔神任务 · 第六幕",
                "region": "蒙德 · 龙脊雪山",
                "descriptionZh": "回到蒙德与琴、凯亚、迪卢克、法尔伽及温迪汇合，前往龙脊雪山调查异常的丘丘人动向，陪伴风神扶摇直上寒天之钉完成蒙德试炼。",
                "descriptionEn": "Return to Mondstadt to join Venti, Varka, Jean, Diluc, and Kaeya, investigate Dragonspine, and ride the winds to Mondstadt's Trial of Usurpation.",
                "sourceUrl": "https://genshin-impact.fandom.com/wiki/Wind_and_Freedom",
            },
            load_en("en_wind-and-freedom.json", audio_urls),
            load_zh("zh_wind-and-freedom.json"),
            [
                ("Go to Mondstadt City & Meet Kaeya", "前往蒙德城 · 偶遇凯亚", [0], [0]),
                ("Knights of Favonius Headquarters", "前往骑士团商议对策", [1], [1]),
                ("Head to Dragonspine", "赶赴龙脊雪山", [2, 3], [2]),
                ("Approach the Unusual Hilichurls", "靠近行为异常的丘丘人", [4, 5, 6], [3]),
                ("Scout from the Air", "飞向空中侦察", [7], [4]),
                ("Observe the Hilichurls & Gather Intel", "观察丘丘人的行为，收集情报", [8], [5]),
                ("Report Back to the Knights", "返回骑士团分享侦察结果", [9], [6]),
                ("Return to Dragonspine & Ride the Wind", "前往龙脊雪山 · 随风扶摇直上", [10, 11, 12, 13, 14], [7, 8, 9, 10]),
                ("Mondstadt's Trial of Usurpation", "完成「僭续试炼」", [15], [11]),
                ("Rejoin Everyone in Mondstadt", "回到众人的身边", [16], [12]),
            ],
            word_to_ref,
            word_occurrences,
        )
    )

    # 5. Thunder and Eternity
    payloads.append(
        compile_quest(
            {
                "id": "thunder-and-eternity",
                "act": "act6",
                "linePrefix": "tae",
                "titleEn": "Thunder and Eternity",
                "titleZh": "雷和永恒",
                "chapterEn": "Chapter VII · Act VI: A Yesterday Sent From Beyond",
                "chapterZh": "第七章 · 第六幕 · 寄自彼岸的昨日",
                "version": "7.2",
                "category": "archon",
                "categoryLabel": "魔神任务 · 第六幕",
                "region": "稻妻 · 天守阁 / 清籁岛",
                "descriptionZh": "圣土化波及鹤观与稻妻，雷电影携那维莱特与希诺宁研究古龙科技改造方案，亲赴清籁岛天云峠以无想一刀平息原始雷元素力并完成稻妻试炼。",
                "descriptionEn": "As the Hallowing reaches Tsurumi and Inazuma, Ei collaborates with Neuvillette and Xilonen before confronting surging primordial Electro atop Amakumo Peak.",
                "sourceUrl": "https://genshin-impact.fandom.com/wiki/Thunder_and_Eternity",
            },
            load_en("en_thunder-and-eternity.json", audio_urls),
            load_zh("zh_thunder-and-eternity.json"),
            [
                ("Arrive in Inazuma City", "前往稻妻城", [0], [0]),
                ("Head to Tenshukaku", "前往天守阁", [1], [1]),
                ("Speak with Raiden Ei", "与雷电影交谈", [2], [2]),
                ("Unexpected Guests: Neuvillette & Xilonen", "与意料之外的客人交谈", [3, 4, 5], [3]),
                ("Rest at Komore Teahouse", "前往木漏茶室休息", [6], [4]),
                ("Check Research Progress at Tenshukaku", "前往天守阁了解研究进展", [7], [5]),
                ("Depart for Seirai Island", "出发前往清籁岛", [8], [6]),
                ("Test the Modified Vessel in Battle", "消灭魔物 · 与影交谈", [9, 10], [7, 8]),
                ("Confront the Primordial Electro atop Amakumo Peak", "直面原始雷元素力与敌袭", [11, 12, 13, 14, 15, 16], [9, 10]),
                ("Calm the Surge & Complete the Trial", "平息雷暴 · 完成「僭续试炼」", [17, 18], [11, 12]),
                ("Return to Tenshukaku", "返回天守阁", [19], [13]),
            ],
            word_to_ref,
            word_occurrences,
        )
    )

    # 6. Nature and Wisdom
    payloads.append(
        compile_quest(
            {
                "id": "nature-and-wisdom",
                "act": "act6",
                "linePrefix": "naw",
                "titleEn": "Nature and Wisdom",
                "titleZh": "草和智慧",
                "chapterEn": "Chapter VII · Act VI: A Yesterday Sent From Beyond",
                "chapterZh": "第七章 · 第六幕 · 寄自彼岸的昨日",
                "version": "7.2",
                "category": "archon",
                "categoryLabel": "魔神任务 · 第六幕",
                "region": "须弥 · 净善宫 / 沙漠",
                "descriptionZh": "回到须弥与提纳里、妮露、纳西妲及大贤者纳菲斯汇合，借用「阿如」之力深入梦境回溯正机之神与绿洲守望者等历史分歧，完成须弥的智慧试炼。",
                "descriptionEn": "Join Nahida, Tighnari, and Nilou in Sumeru, enter dreams of diverging timelines powered by Aaru, and face Sumeru's Trial of Usurpation.",
                "sourceUrl": "https://genshin-impact.fandom.com/wiki/Nature_and_Wisdom",
            },
            load_en("en_nature-and-wisdom.json", audio_urls),
            load_zh("zh_nature-and-wisdom.json"),
            [
                ("Arrive in Sumeru City", "前往须弥城 · 与提纳里和妮露交谈", [0, 1, 2], [0]),
                ("Sanctuary of Surasthana", "去净善宫见纳西妲", [3], [1]),
                ("Near the Nail of Retribution", "与纳西妲同去判罚之钉附近", [4, 5], [2]),
                ("Invoke the Power of Aaru", "前去使用「阿如」的力量", [6], [3]),
                ("Assess the Desert Dreamscape", "与纳西妲的替身交谈，整理现状", [7], [4]),
                ("Approach the Nail Through the Sandstorm", "尝试靠近判罚之钉", [8, 9], [5]),
                ("Dream Divergence I: Shouki no Kami", "梦境分歧 · 正机之神与碎片抉择", [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21], [6, 7]),
                ("Dream Divergence II: Apep's Oasis", "梦境分歧 · 阿佩普体内与火种", [22, 23, 24, 25], [8, 9]),
                ("Dream Divergence III: The Sacred Flame", "梦境分歧 · 抑制污染扩散", [26, 27, 28, 29, 30, 31], [10, 11]),
                ("Converse with Esoptron", "与「光之镜」交谈", [32], [12]),
                ("Return & Speak with Nahida", "试炼完成 · 与纳西妲交谈", [33], [13]),
            ],
            word_to_ref,
            word_occurrences,
        )
    )

    # 7. Fire and War
    payloads.append(
        compile_quest(
            {
                "id": "fire-and-war",
                "act": "act6",
                "linePrefix": "faw",
                "titleEn": "Fire and War",
                "titleZh": "火和战争",
                "chapterEn": "Chapter VII · Act VI: A Yesterday Sent From Beyond",
                "chapterZh": "第七章 · 第六幕 · 寄自彼岸的昨日",
                "version": "7.2",
                "category": "archon",
                "categoryLabel": "魔神任务 · 第六幕",
                "region": "纳塔 · 圣火竞技场 / 六大部族",
                "descriptionZh": "与芙宁娜、卡齐娜、伊涅芙及玛薇卡齐聚纳塔，拜访茜特菈莉并走访六大部族图腾柱，见证火神驾驭驰轮车突破极限、叩见夜神完成纳塔试炼。",
                "descriptionEn": "Gather with Mavuika, Furina, Citlali, and Natlan's six tribes as the Pyro Archon races the Spiritway to meet the Lord of the Night and complete Natlan's trial.",
                "sourceUrl": "https://genshin-impact.fandom.com/wiki/Fire_and_War",
            },
            load_en("en_fire-and-war.json", audio_urls),
            load_zh("zh_fire-and-war.json"),
            [
                ("Stadium of the Sacred Flame", "前往圣火竞技场 · 偶遇芙宁娜与卡齐娜", [0], [0]),
                ("The Speaker's Chamber", "前往「话事处」见玛薇卡", [1], [1]),
                ("Visit Citlali's Home", "去拜访茜特菈莉", [2], [2]),
                ("Tribe I: Children of Echoes", "走访部族 · 回声之子（帕加尔）", [3, 4], [3]),
                ("Tribe II: Scions of the Canopy", "走访部族 · 悬木人（基尼奇与阿乔）", [5, 6], [4]),
                ("Tribe III: People of the Springs", "走访部族 · 流泉之众（芙宁娜与玛拉妮）", [7, 8], [5]),
                ("Tribe IV: Masters of the Night-Wind", "走访部族 · 烟谜主（茜特菈莉与欧洛伦）", [9, 10], [7]),
                ("Tribe V: Flower-Feather Clan", "走访部族 · 花羽会（恰斯卡与伊涅芙）", [11, 12], [6]),
                ("Tribe VI: Collective of Plenty", "走访部族 · 沃陆之邦（伊安珊与瓦雷莎）", [13, 14], [8]),
                ("Select a Tribe & Ride the Flamestrider", "选择部族 · 驾驭驰轮车疾驰", [15, 16, 17, 18, 19, 20], [9, 10, 11]),
                ("Meet the Lord of the Night", "寻找夜神", [21], [12]),
                ("Natlan's Trial & Return to the Sacred Flame", "完成「僭续试炼」 · 返回圣火竞技场", [22], [13, 14, 15]),
            ],
            word_to_ref,
            word_occurrences,
        )
    )

    # 8. Knocking at the Door to the Final Act
    manual_zh = json.loads((SCRATCH / "zh_knocking_manual.json").read_text(encoding="utf-8"))
    payloads.append(
        compile_quest(
            {
                "id": "knocking-at-the-door-to-the-final-act",
                "act": "act6",
                "linePrefix": "kdfa",
                "titleEn": "Knocking at the Door to the Final Act",
                "titleZh": "叩响终幕之门",
                "chapterEn": "Chapter VII · Act VI: A Yesterday Sent From Beyond",
                "chapterZh": "第七章 · 第六幕 · 寄自彼岸的昨日",
                "version": "7.2",
                "category": "archon",
                "categoryLabel": "魔神任务 · 第六幕",
                "region": "璃月沉玉谷 · 天空岛「神座」",
                "descriptionZh": "六国试炼全部告捷，七国代表齐聚沉玉谷踏入天空岛「神座」，直面努克瓦揭晓「原神」与最后四十二日的残酷真相，并立下反抗到底的誓言。",
                "descriptionEn": "With all trials cleared, the leaders of Teyvat step through the doorway to Celestia's Divine Throne, uncovering the shocking truth behind allogenes and the final 42 days.",
                "sourceUrl": "https://genshin-impact.fandom.com/wiki/Knocking_at_the_Door_to_the_Final_Act",
            },
            load_en("en_knocking-at-the-door-to-the-final-act.json", audio_urls),
            [],
            [
                ("Gather Before the Doorway at Chenyu Vale", "沉玉谷门前 · 七国代表齐聚", [0], []),
                ("Celestia's Divine Throne & Nukvah", "踏入天空岛「神座」 · 直面努克瓦", [1], []),
                ("The Truth of Allogenes & The 42-Day Countdown", "重返沉玉谷 · 四十二日之约与抉择", [2], []),
                ("Optional Chat: Anastasya & Ei", "会后交谈 · 安娜丝塔夏与影", [3], []),
                ("Optional Chat: Furina, Ningguang & Venti", "会后交谈 · 芙宁娜、凝光与温迪", [4], []),
                ("Optional Chat: Mavuika & Nahida", "会后交谈 · 玛薇卡与纳西妲", [5], []),
            ],
            word_to_ref,
            word_occurrences,
            manual_zh=manual_zh,
        )
    )

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    summaries = []
    tot_lines = tot_voiced = tot_aligned = 0
    for payload in payloads:
        (OUT_DIR / f"{payload['id']}.json").write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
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
        tot_lines += st["lines"]
        tot_voiced += st["voiced"]
        tot_aligned += st["alignedZh"]
        print(
            f"[{payload['act']}][{payload['id']:38s}] steps={st['steps']:2d} lines={st['lines']:3d} "
            f"voiced={st['voiced']:3d} alignedZh={st['alignedZh']:3d} ({st['alignedZh']/max(1,st['lines'])*100:5.1f}%) "
            f"words={st['uniqueWords']:3d}"
        )

    (OUT_DIR / "index.json").write_text(
        json.dumps({"version": 2, "quests": summaries}, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (OUT_DIR / "word-occurrences.json").write_text(
        json.dumps(word_occurrences, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    print(f"\n=== GRAND TOTAL (8 quests) ===")
    print(f"Lines: {tot_lines} | Voiced: {tot_voiced} | Aligned ZH: {tot_aligned} ({tot_aligned/max(1,tot_lines)*100:.1f}%)")
    print(f"Unique Word-Atlas entries linked: {len(word_occurrences)}")


if __name__ == "__main__":
    main()
