import { Bookmark, BookmarkCheck, ChevronDown, ChevronUp, ExternalLink, Headphones, Lightbulb, Share2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Entry, WordRef } from "../atlas/types";
import { useAtlas } from "../atlas/context";
import { splitHighlight, splitPair } from "../lib/text";
import { loadWordOccurrences } from "../quests/data";
import type { WordOccurrence } from "../quests/types";
import { formatInterval, isMastered } from "../store/srs";
import { toggleBookmark, useStore } from "../store/store";
import { Illustration } from "./Illustration";
import { Speak } from "./Speak";
import { shareWord } from "./share";
import { currentLocation, go, openWord } from "../lib/router";

export function Highlight({ text, word }: { text: string; word: string }) {
  const parts = splitHighlight(text, word);
  if (!parts) return <>{text}</>;
  return (
    <>
      {parts[0]}
      <mark>{parts[1]}</mark>
      {parts[2]}
    </>
  );
}

export function Pronounce({ entry, refw }: { entry: Entry; refw: WordRef | Entry }) {
  const atlas = useAtlas();
  const accent = useStore((s) => s.settings.accent);
  const both = entry.uk && entry.us && entry.uk !== entry.us;
  const items: ["uk" | "us", string, string][] = both
    ? [["uk", "英", entry.uk], ["us", "美", entry.us]]
    : [[accent, accent === "uk" ? "英" : "美", entry.uk || entry.us]];
  if (!both && items[0][2] === "") return null;
  return (
    <div className="pron">
      {(accent === "us" ? [...items].reverse() : items).map(([acc, label, ipa]) => (
        <Speak
          key={acc}
          url={atlas.audio(refw, acc)}
          text={entry.w}
          accent={acc}
          size="sm"
          label={
            <>
              <em>{label}</em>
              <span className="ipa">{ipa}</span>
            </>
          }
        />
      ))}
    </div>
  );
}

export function EntryView({ entry, mode = "detail", eager = true }: { entry: Entry; mode?: "detail" | "intro" | "reveal"; eager?: boolean }) {
  const atlas = useAtlas();
  const ref = atlas.byId.get(entry.id);
  const card = useStore((s) => s.progress.cards[entry.id]);
  const saved = useStore((s) => s.progress.bookmarks.includes(entry.id));
  const accent = useStore((s) => s.settings.accent);
  const questMode = useStore((s) => s.settings.questMode);
  const topicIdx = atlas.topics.findIndex((t) => t[0] === entry.topic);
  const topic = atlas.topics[topicIdx];
  const exUrls = [atlas.audio(entry, "ex"), atlas.audio(entry, "ex2")];
  const famLinks = entry.fam.map((f) => {
    const w = f.replace(/\s*\(.*\)\s*$/, "").trim().toLowerCase();
    const hit = atlas.words.find((x) => x.word.toLowerCase() === w);
    return { label: f, id: hit?.id };
  });
  const status = card ? (isMastered(card) ? "已掌握" : "学习中") : null;
  const [occurrences, setOccurrences] = useState<WordOccurrence[]>([]);
  const [showAllOcc, setShowAllOcc] = useState(false);
  const [occQuestFilter, setOccQuestFilter] = useState<string>("all");

  useEffect(() => {
    let live = true;
    setShowAllOcc(false);
    setOccQuestFilter("all");
    loadWordOccurrences().then((map) => {
      if (!live) return;
      const raw = map[entry.id] ?? [];
      // Deduplicate identical dialogue lines across quests/steps (prefer voiced + translated entries)
      const bySentence = new Map<string, WordOccurrence>();
      for (const occ of raw) {
        const key = `${occ.speakerEn.trim().toLowerCase()}::${occ.en.trim().replace(/\s+/g, " ").toLowerCase()}`;
        const prev = bySentence.get(key);
        if (!prev) {
          bySentence.set(key, occ);
        } else {
          const prevScore = (prev.audioUrl ? 2 : 0) + (prev.zh.trim() ? 1 : 0);
          const curScore = (occ.audioUrl ? 2 : 0) + (occ.zh.trim() ? 1 : 0);
          if (curScore > prevScore) bySentence.set(key, occ);
        }
      }
      const deduped = [...bySentence.values()];

      // Prioritize occurrences from the quest the user is currently reading, then diversify across distinct quests
      const loc = currentLocation();
      const activeQuestId = loc.route.page === "quests" ? loc.route.id : undefined;
      const activeFirst = activeQuestId
        ? [
            ...deduped.filter((o) => o.questId === activeQuestId),
            ...deduped.filter((o) => o.questId !== activeQuestId),
          ]
        : deduped;

      const seenQuests = new Set<string>();
      const diverseHead: WordOccurrence[] = [];
      const rest: WordOccurrence[] = [];
      for (const occ of activeFirst) {
        if (!seenQuests.has(occ.questId)) {
          seenQuests.add(occ.questId);
          diverseHead.push(occ);
        } else {
          rest.push(occ);
        }
      }
      setOccurrences([...diverseHead, ...rest]);
    });
    return () => {
      live = false;
    };
  }, [entry.id]);

  const occQuestGroups = useMemo(() => {
    const counts = new Map<string, { questId: string; titleZh: string; count: number }>();
    for (const occ of occurrences) {
      const prev = counts.get(occ.questId);
      if (prev) prev.count++;
      else counts.set(occ.questId, { questId: occ.questId, titleZh: occ.questTitleZh, count: 1 });
    }
    return [...counts.values()];
  }, [occurrences]);

  const filteredOccs = useMemo(
    () => (occQuestFilter === "all" ? occurrences : occurrences.filter((o) => o.questId === occQuestFilter)),
    [occurrences, occQuestFilter],
  );
  const visibleOccs = showAllOcc || occQuestFilter !== "all" ? filteredOccs : filteredOccs.slice(0, 3);

  const regularExamples =
    entry.ex.length > 0 ? (
      <section className="block">
        <h3 className="eyebrow">例句</h3>
        <ul className="examples">
          {entry.ex.map((x, i) => (
            <li key={i}>
              {entry.ex.length > 1 && <span className={`ex-tag ${i ? "is-ielts" : ""}`}>{i ? "雅思语境" : "日常"}</span>}
              <p className="ex-en" lang="en">
                <Highlight text={x.en} word={entry.w} />
                <Speak url={exUrls[i] ?? null} text={x.en} accent={i === 1 && exUrls[1] ? "us" : accent} size="sm" className="ex-speak" />
              </p>
              <p className="ex-zh">{x.zh}</p>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  const questExamples =
    occurrences.length > 0 ? (
      <section className="block quest-occ">
        <div className="quest-occ-head">
          <h3 className="eyebrow quest-occ-title">
            <Headphones size={13} /> 原神剧情原声语境（{occurrences.length} 处 · {occQuestGroups.length} 个任务）
          </h3>
        </div>
        {occQuestGroups.length > 1 && (showAllOcc || occQuestFilter !== "all") && (
          <div className="quest-occ-filters" role="group" aria-label="按剧情任务筛选语境">
            <button
              type="button"
              className={`q-pill ${occQuestFilter === "all" ? "is-on" : ""}`}
              onClick={() => setOccQuestFilter("all")}
            >
              全部 ({occurrences.length})
            </button>
            {occQuestGroups.map((g) => (
              <button
                key={g.questId}
                type="button"
                className={`q-pill ${occQuestFilter === g.questId ? "is-on" : ""}`}
                onClick={() => setOccQuestFilter(g.questId)}
              >
                {g.titleZh} ({g.count})
              </button>
            ))}
          </div>
        )}
        <ul className="examples">
          {visibleOccs.map((occ) => (
            <li key={occ.lineId} className="quest-occ-item">
              <div className="quest-occ-meta">
                <span className="ex-tag is-quest">
                  {occ.questTitleZh} · {occ.speakerEn}
                  {occ.speakerZh && occ.speakerZh !== occ.speakerEn ? ` (${occ.speakerZh})` : ""}
                </span>
                <button
                  type="button"
                  className="quest-occ-jump"
                  onClick={() =>
                    go(
                      { page: "quests", id: occ.questId, step: occ.stepIndex, line: occ.lineId },
                      null,
                    )
                  }
                >
                  查看上下文 <ExternalLink size={12} />
                </button>
              </div>
              <p className="ex-en" lang="en">
                <Highlight text={occ.en} word={entry.w} />
                <Speak url={occ.audioUrl} text={occ.en} accent="us" size="sm" className="ex-speak" />
              </p>
              {occ.zh && <p className="ex-zh">{occ.zh}</p>}
            </li>
          ))}
        </ul>
        {occurrences.length > 3 && (
          <button
            type="button"
            className="btn btn-ghost btn-sm quest-occ-more"
            onClick={() => {
              if (showAllOcc) {
                setShowAllOcc(false);
                setOccQuestFilter("all");
              } else {
                setShowAllOcc(true);
              }
            }}
          >
            {showAllOcc ? (
              <>
                <ChevronUp size={14} /> 收起语境
              </>
            ) : (
              <>
                <ChevronDown size={14} /> 展开全部 {occurrences.length} 处剧情语境
              </>
            )}
          </button>
        )}
      </section>
    ) : null;

  return (
    <article className={`entry entry-${mode}`}>
      <div className="entry-art">
        <Illustration src={atlas.img(entry)} word={entry.w} topic={topicIdx} eager={eager} alt={`${entry.w} 插画`} />
      </div>
      <div className="entry-body">
        <header className="entry-head">
          <div className="entry-tags">
            <span className={`chip chip-level lv-${entry.cefr}`}>{entry.cefr}</span>
            {topic && <span className="chip">{topic[1]}</span>}
            {status && <span className={`chip chip-status ${status === "已掌握" ? "is-done" : ""}`}>{status}</span>}
          </div>
          {mode === "detail" && (
            <div className="entry-actions">
              <button className={`icon-btn ${saved ? "is-on" : ""}`} onClick={() => toggleBookmark(entry.id)} aria-pressed={saved} aria-label={saved ? "取消收藏" : "收藏"} title={saved ? "取消收藏" : "收藏"}>
                {saved ? <BookmarkCheck size={19} /> : <Bookmark size={19} />}
              </button>
              <button className="icon-btn" onClick={() => shareWord(atlas, entry)} aria-label="生成分享卡片" title="生成分享卡片">
                <Share2 size={19} />
              </button>
            </div>
          )}
        </header>
        {ref && (
          <p className="specimen">
            № {String(ref.order + 1).padStart(4, "0")}
            <i />
            Snowbound Words
          </p>
        )}
        <h2 className="headword" lang="en">
          {entry.w}
        </h2>
        <Pronounce entry={entry} refw={ref ?? entry} />

        <ol className="senses">
          {entry.senses.map((s, i) => (
            <li key={i}>
              <span className="pos">{s.pos}</span>
              <span className="zh">{s.zh}</span>
              {s.en && (
                <span className="en" lang="en">
                  {s.en}
                </span>
              )}
            </li>
          ))}
        </ol>

        {questMode ? (
          <>
            {questExamples}
            {regularExamples}
          </>
        ) : (
          <>
            {regularExamples}
            {questExamples}
          </>
        )}

        {entry.col.length > 0 && (
          <section className="block">
            <h3 className="eyebrow">常用搭配</h3>
            <ul className="collocations">
              {entry.col.map((c) => {
                const { en, zh } = splitPair(c);
                return (
                  <li key={c}>
                    <span lang="en">{en}</span>
                    {zh && <small>{zh}</small>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {(famLinks.length > 0 || entry.syn.length > 0 || entry.ant.length > 0) && (
          <section className="block relations">
            {famLinks.length > 0 && (
              <div>
                <h3 className="eyebrow">词族</h3>
                <p>
                  {famLinks.map((f) =>
                    f.id && mode === "detail" ? (
                      <button key={f.label} className="link" onClick={() => openWord(f.id!)}>
                        {f.label}
                      </button>
                    ) : (
                      <span key={f.label}>{f.label}</span>
                    ),
                  )}
                </p>
              </div>
            )}
            {entry.syn.length > 0 && (
              <div>
                <h3 className="eyebrow">近义</h3>
                <p>{entry.syn.map((s) => <span key={s}>{s}</span>)}</p>
              </div>
            )}
            {entry.ant.length > 0 && (
              <div>
                <h3 className="eyebrow">反义</h3>
                <p>{entry.ant.map((s) => <span key={s}>{s}</span>)}</p>
              </div>
            )}
          </section>
        )}

        {entry.tip && (
          <aside className="tip">
            <Lightbulb size={17} strokeWidth={1.8} />
            <p>{entry.tip}</p>
          </aside>
        )}

        {entry.note && <p className="usage-note">用法提醒：{entry.note}</p>}

        {mode === "detail" && card && (
          <p className="memory-note">
            {card.due <= Date.now() ? "现在可以复习" : `下次复习 ${formatInterval(card.due - Date.now())}后`} · 记忆稳定度 {card.s < 1 ? "<1" : Math.round(card.s)} 天 · 已复习 {card.reps} 次
          </p>
        )}
      </div>
    </article>
  );
}
