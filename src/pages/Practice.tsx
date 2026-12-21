import {
  ArrowRight,
  AudioWaveform,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Eye,
  Headphones,
  Keyboard,
  Lightbulb,
  Play,
  Quote,
  RotateCcw,
  Shuffle,
  Type,
  Volume2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { prefetch, useAtlas } from "../atlas/context";
import type { Entry } from "../atlas/types";
import { play, stopAudio } from "../lib/audio";
import { go, openWord } from "../lib/router";
import { cue } from "../lib/sound";
import { hashSeed } from "../lib/text";
import { clean, correctCharacterCount, practiceBatch, same, typingDelta, typingMetrics } from "../lib/typing";
import { buildClozeRound, checkClozeAnswer, type ClozeQuestion } from "../quests/cloze";
import { loadWordOccurrences, useQuestWordIds } from "../quests/data";
import { CURATED_EAR_LESSONS, useEarLessonsDone, type EarLesson } from "../quests/earOpener";
import type { WordOccurrencesMap } from "../quests/types";
import { store, useStore } from "../store/store";
import { AmbiencePicker } from "../ui/Ambience";
import { EarOpener } from "../ui/EarOpener";
import { Illustration } from "../ui/Illustration";
import { Speak } from "../ui/Speak";

type Mode = "word" | "sentence" | "dictation" | "cloze";
type Source = "recent" | "mistakes" | "saved" | "path";

const MODES: [Mode, string, string, typeof Type][] = [
  ["word", "单词", "看图写出单词", Type],
  ["sentence", "例句", "照着抄写，练出手感", Keyboard],
  ["dictation", "听写", "只听声音，写下整句", Headphones],
  ["cloze", "剧情完形", "听原神原声，填出台词空缺词", Quote],
];
const SOURCES: [Source, string][] = [
  ["recent", "最近学过"],
  ["mistakes", "错词本"],
  ["saved", "收藏"],
  ["path", "学习路线"],
];

export function Practice() {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const startLevel = useStore((s) => s.settings.startLevel);
  const questMode = useStore((s) => s.settings.questMode);
  const [mode, setMode] = useState<Mode>("word");
  const questWordIds = useQuestWordIds(questMode || mode === "cloze");
  const [source, setSource] = useState<Source>(() => (Object.keys(progress.cards).length ? "recent" : "path"));
  const [occurrences, setOccurrences] = useState<WordOccurrencesMap | null>(null);
  const [round, setRound] = useState<{ entries: Entry[]; key: number } | null>(null);
  const [clozeRound, setClozeRound] = useState<{ questions: ClozeQuestion[]; key: number } | null>(null);
  const [activeEarLesson, setActiveEarLesson] = useState<EarLesson | null>(null);
  const earDone = useEarLessonsDone();
  const earDoneSet = useMemo(() => new Set(earDone), [earDone]);

  useEffect(() => {
    if (mode !== "cloze" || occurrences) return;
    let live = true;
    void loadWordOccurrences().then((map) => {
      if (live) setOccurrences(map);
    });
    return () => {
      live = false;
    };
  }, [mode, occurrences]);

  const pool = useMemo(() => {
    const requireQuest = questMode || mode === "cloze";
    if (requireQuest && !questWordIds) return [];
    const allowed = requireQuest ? questWordIds : null;
    const learned = Object.entries(progress.cards)
      .sort((a, b) => (b[1].last ?? 0) - (a[1].last ?? 0))
      .map(([id]) => id);
    const ids =
      source === "recent"
        ? learned
        : source === "mistakes"
          ? progress.mistakes
          : source === "saved"
            ? progress.bookmarks
            : atlas.words
                .filter((w) => w.cefr >= startLevel && (!allowed || allowed.has(w.id)))
                .slice(0, requireQuest ? 1200 : 400)
                .map((w) => w.id);
    return ids.filter((id) => atlas.byId.has(id) && (!allowed || allowed.has(id)));
  }, [atlas, progress.cards, progress.mistakes, progress.bookmarks, source, startLevel, questMode, questWordIds, mode]);

  const start = async () => {
    if (mode === "cloze") {
      const map = occurrences ?? (await loadWordOccurrences());
      if (!occurrences) setOccurrences(map);
      const questions = buildClozeRound(pool, map, atlas.byId, 10, hashSeed(String(Date.now())));
      if (questions.length) setClozeRound({ questions, key: Date.now() });
      return;
    }
    const ids = practiceBatch(pool, hashSeed(String(Date.now())));
    const entries = (await prefetch(atlas, ids)).filter((e): e is Entry => !!e && (mode === "word" || e.ex.length > 0));
    if (entries.length) setRound({ entries, key: Date.now() });
  };

  if (clozeRound) {
    return (
      <ClozeRound
        key={clozeRound.key}
        questions={clozeRound.questions}
        onExit={() => setClozeRound(null)}
        onAgain={start}
      />
    );
  }
  if (round) return <TypingRound key={round.key} mode={mode === "cloze" ? "sentence" : mode} entries={round.entries} onExit={() => setRound(null)} onAgain={start} />;

  const best = progress.typing.filter((t) => t.mode === mode).reduce((m, t) => Math.max(m, t.wpm), 0);
  const bestClozeAcc = progress.typing.filter((t) => t.mode === "cloze").reduce((m, t) => Math.max(m, t.accuracy), 0);
  return (
    <div className="page practice">
      <header className="page-head">
        <p className="eyebrow">练习 · Typing Studio{questMode ? " · 剧情模式" : ""}</p>
        <h1 className="display">让手，也记住它们。</h1>
        <p className="lede">
          {questMode ? "当前为剧情模式，仅从剧情联动词汇中抽题；打字只练拼写和手感，不会改动记忆进度。" : "打字只练拼写和手感，不会改动记忆进度。"}
        </p>
      </header>
      <div className="practice-grid">
        <section className="panel">
          <h3 className="eyebrow">模式</h3>
          <div className="mode-cards">
            {MODES.map(([k, name, desc, Icon]) => (
              <button key={k} className={`mode-card ${mode === k ? "is-on" : ""}`} onClick={() => setMode(k)} aria-pressed={mode === k}>
                <Icon size={22} strokeWidth={1.7} />
                <b>{name}</b>
                <small>{desc}</small>
              </button>
            ))}
          </div>
          <h3 className="eyebrow">词来自</h3>
          <div className="segmented segmented-wide">
            {SOURCES.map(([k, label]) => (
              <button key={k} className={source === k ? "is-on" : ""} onClick={() => setSource(k)} aria-pressed={source === k}>
                {label}
              </button>
            ))}
          </div>
          <p className="muted">
            {pool.length
              ? mode === "cloze"
                ? `可抽取 ${pool.length} 个剧情联动词的原声台词，每轮随机 10 句听音挖空填空。`
                : source === "path"
                  ? `从${questMode ? "剧情" : ""}学习路线的前 ${pool.length} 个词里随机抽 10 个。`
                  : `可练 ${pool.length} 个${questMode ? "剧情" : ""}词，每轮随机 10 个。`
              : questMode || mode === "cloze"
                ? "当前来源下还没有剧情词，先去背几个，或切换到「学习路线」。"
                : "这里还没有词，先去学几个，或换个来源。"}
          </p>
          <button className="btn btn-primary btn-xl" onClick={start} disabled={!pool.length}>
            开始一轮
          </button>
        </section>
        <section className="panel practice-side">
          <img src={`${import.meta.env.BASE_URL}brand/${mode === "dictation" || mode === "cloze" ? "listen" : "typing"}.webp`} alt="" />
          <dl className="mini-stats">
            <div>
              <dt>{mode === "cloze" ? "最佳准确率" : "最佳速度"}</dt>
              <dd>
                {mode === "cloze" ? bestClozeAcc : best}
                <small>{mode === "cloze" ? "%" : "WPM"}</small>
              </dd>
            </div>
            <div>
              <dt>完成轮次</dt>
              <dd>{progress.typing.length}</dd>
            </div>
          </dl>
          <p className="muted">
            {mode === "cloze"
              ? "优先抽取带《原神》角色原声配音的双语台词，支持字母提示与词形变化检查。"
              : "WPM 按标准每 5 个字符计 1 词，只统计正确输入。"}
          </p>
        </section>
      </div>

      {/* Featured 90-second Ear-Opener Interactive Micro-Lessons */}
      <section className="panel ear-studio-section" aria-label="雪笺开耳计划">
        <div className="ear-studio-head">
          <div>
            <p className="eyebrow">
              <AudioWaveform size={13} /> 雪笺开耳计划 · 90 秒原声拆解（已通关 {CURATED_EAR_LESSONS.filter((l) => earDoneSet.has(l.id)).length}/{CURATED_EAR_LESSONS.length}）
            </p>
            <h2 className="ear-studio-title">盲听 → 拆连读 → 关字幕回放验证</h2>
            <p className="muted">
              精选《原神》地道美式口语与连读原声，配真实动态声波与局部 A-B 切片复读；你也可以在「剧情」页任意一句台词上点击波形图标进入开耳模式。
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              const undone = CURATED_EAR_LESSONS.filter((l) => !earDoneSet.has(l.id));
              const list = undone.length ? undone : CURATED_EAR_LESSONS;
              const picked = list[Math.floor(Math.random() * list.length)];
              setActiveEarLesson(picked);
            }}
          >
            <Shuffle size={15} /> 随机来一期
          </button>
        </div>

        <div className="ear-deck-grid">
          {CURATED_EAR_LESSONS.map((lesson) => {
            const completed = earDoneSet.has(lesson.id);
            const speakers = [...new Set(lesson.tracks.map((t) => t.speakerZh || t.speakerEn))].join(" & ");
            return (
              <button
                key={lesson.id}
                type="button"
                className={`ear-tape-card ${completed ? "is-done" : ""}`}
                onClick={() => setActiveEarLesson(lesson)}
              >
                <div className="ear-tape-card-top">
                  <span className="ear-tape-num">EP {lesson.epNum}</span>
                  <span className="ear-tape-spk">{speakers}</span>
                  {completed && (
                    <span className="ear-tape-done" title="已完成">
                      <CheckCircle2 size={14} />
                    </span>
                  )}
                </div>
                <b className="ear-tape-title">{lesson.titleZh}</b>
                <small className="ear-tape-hook">{lesson.hookZh}</small>
                <div className="ear-tape-foot-row">
                  <span>{lesson.tracks.length > 1 ? "双轨对话" : "单句精拆"} · {lesson.chunks.length} 个词块</span>
                  <span className="ear-tape-go">
                    <Play size={12} /> 开耳
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {activeEarLesson && (
        <EarOpener
          lesson={activeEarLesson}
          onClose={() => setActiveEarLesson(null)}
          onNextLesson={() => {
            const curIdx = CURATED_EAR_LESSONS.findIndex((l) => l.id === activeEarLesson.id);
            if (curIdx >= 0) {
              setActiveEarLesson(CURATED_EAR_LESSONS[(curIdx + 1) % CURATED_EAR_LESSONS.length]);
            }
          }}
        />
      )}
    </div>
  );
}

function ClozeRound({
  questions,
  onExit,
  onAgain,
}: {
  questions: ClozeQuestion[];
  onExit: () => void;
  onAgain: () => void;
}) {
  const settings = useStore((s) => s.settings);
  const [idx, setIdx] = useState(0);
  const [value, setValue] = useState("");
  const [hints, setHints] = useState(0);
  const [showMeaning, setShowMeaning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [resolved, setResolved] = useState<{ status: "correct" | "revealed"; clean: boolean } | null>(null);
  const [results, setResults] = useState<Array<{ q: ClozeQuestion; clean: boolean; status: "correct" | "revealed" }>>([]);
  const [done, setDone] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const q = questions[idx];

  const playVoice = useCallback(
    (rate = 1) => {
      if (!q) return;
      void play(q.occ.audioUrl, q.occ.en, "us", rate);
    },
    [q],
  );

  useEffect(() => {
    setValue("");
    setHints(0);
    setShowMeaning(false);
    setNotice(null);
    setResolved(null);
    inputRef.current?.focus();
    if (q && settings.autoplay) {
      void play(q.occ.audioUrl, q.occ.en, "us", 1);
    }
  }, [idx, q, settings.autoplay]);

  useEffect(() => () => stopAudio(), []);

  const advanceNext = useCallback(() => {
    stopAudio();
    if (idx + 1 >= questions.length) {
      setDone(true);
      const cleanCount = results.filter((r) => r.clean).length;
      const accuracy = questions.length ? Math.round((cleanCount / questions.length) * 100) : 0;
      store.progress((p) => ({
        ...p,
        typing: [...p.typing, { at: Date.now(), mode: "cloze" as const, items: questions.length, wpm: 0, accuracy }].slice(-500),
      }));
    } else {
      setIdx((n) => n + 1);
    }
  }, [idx, questions.length, results]);

  useEffect(() => {
    if (!resolved || done) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      const t = e.target as HTMLElement;
      if (t.tagName === "BUTTON" || t.tagName === "A") return;
      e.preventDefault();
      advanceNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [resolved, done, advanceNext]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!q || resolved) return;
    const verdict = checkClozeAnswer(value, q.answer, q.headword);
    if (verdict === "exact") {
      if (settings.sfx) void cue("correct");
      const isClean = hints === 0 && !showMeaning;
      setNotice(null);
      setResolved({ status: "correct", clean: isClean });
      setResults((prev) => [...prev, { q, clean: isClean, status: "correct" }]);
      return;
    }
    if (settings.sfx) void cue("wrong");
    if (verdict === "base-form") {
      setNotice(`词根对了！注意句中的词形变化（共 ${q.answer.length} 个字母）`);
    } else {
      setNotice(`不太对，可以点「提示字母」或再听一遍原声（共 ${q.answer.length} 个字母）`);
    }
    inputRef.current?.focus();
  };

  const handleHint = () => {
    if (!q || resolved) return;
    const nextHints = Math.min(q.answer.length - 1, hints + 1);
    setHints(nextHints);
    setValue(q.answer.slice(0, nextHints));
    setNotice(null);
    inputRef.current?.focus();
  };

  const handleReveal = () => {
    if (!q || resolved) return;
    if (settings.sfx) void cue("flip");
    setValue(q.answer);
    setNotice(null);
    setResolved({ status: "revealed", clean: false });
    setResults((prev) => [...prev, { q, clean: false, status: "revealed" }]);
  };

  if (done) {
    const correctTotal = results.filter((r) => r.status === "correct").length;
    const cleanTotal = results.filter((r) => r.clean).length;
    const acc = questions.length ? Math.round((cleanTotal / questions.length) * 100) : 0;
    return (
      <div className="page practice">
        <section className="panel typing-done cloze-done">
          <p className="eyebrow">剧情原声完形完成</p>
          <h1 className="display">
            {acc}
            <small>%</small>
          </h1>
          <p className="lede">
            独立填对 {cleanTotal} / {questions.length} 句（共完成答对 {correctTotal} 句）
          </p>
          <ul className="cloze-summary-list">
            {results.map((item) => (
              <li key={`${item.q.wordId}-${item.q.occ.lineId}`} className={`cloze-summary-item ${item.status === "revealed" ? "is-revealed" : ""}`}>
                <div className="cloze-summary-head">
                  <button
                    type="button"
                    className="cloze-word-pill"
                    onClick={() => openWord(item.q.wordId)}
                    title={`查看 ${item.q.headword} 详情`}
                  >
                    <b lang="en">{item.q.answer}</b>
                    <span>{item.q.zhMeaning}</span>
                  </button>
                  <div className="cloze-summary-actions">
                    <Speak url={item.q.occ.audioUrl} text={item.q.occ.en} accent="us" size="sm" />
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() =>
                        go({
                          page: "quests",
                          id: item.q.occ.questId,
                          step: item.q.occ.stepIndex,
                          line: item.q.occ.lineId,
                        })
                      }
                      aria-label="查看剧情上下文"
                      title="跳回剧情上下文"
                    >
                      <ExternalLink size={15} />
                    </button>
                  </div>
                </div>
                <p className="cloze-summary-en" lang="en">
                  {item.q.before}
                  <mark>{item.q.answer}</mark>
                  {item.q.after}
                </p>
                <p className="cloze-summary-zh">{item.q.occ.zh}</p>
              </li>
            ))}
          </ul>
          <div className="summary-actions">
            <button className="btn btn-ghost" onClick={onExit}>
              返回
            </button>
            <button className="btn btn-primary btn-xl" onClick={onAgain} autoFocus>
              <RotateCcw size={18} /> 再来一轮
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page practice typing cloze">
      <header className="typing-top">
        <button className="btn btn-ghost" onClick={onExit}>
          结束
        </button>
        <AmbiencePicker />
        <div className="learn-progress">
          <span style={{ width: `${(idx / questions.length) * 100}%` }} />
        </div>
        <span className="typing-meter">
          <b>{idx + 1}</b> / {questions.length}
        </span>
      </header>

      <section className="panel cloze-stage">
        <div className="cloze-meta">
          <span className="ex-tag is-quest">
            {q.occ.questTitleZh} · {q.occ.speakerEn}
            {q.occ.speakerZh && q.occ.speakerZh !== q.occ.speakerEn ? ` (${q.occ.speakerZh})` : ""}
          </span>
          <div className="cloze-audio-bar">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => playVoice(1)}>
              <Volume2 size={15} /> {q.occ.audioUrl ? "听原声" : "听朗读"}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => playVoice(0.75)}>
              0.75x 慢速
            </button>
          </div>
        </div>

        <p className="cloze-sentence" lang="en">
          {q.before}
          {resolved ? (
            <mark className={`cloze-filled ${resolved.status === "revealed" ? "is-revealed" : "is-correct"}`}>
              {q.answer}
            </mark>
          ) : (
            <span className="cloze-blank-slot" onClick={() => inputRef.current?.focus()}>
              {value || "·".repeat(Math.min(14, Math.max(4, q.answer.length)))}
            </span>
          )}
          {q.after}
        </p>

        <p className="cloze-zh-line">{q.occ.zh}</p>

        {showMeaning && !resolved && (
          <p className="cloze-hint-chip">
            目标词义：<b>{q.zhMeaning}</b>（{q.answer.length} 个字母）
          </p>
        )}
        {notice && !resolved && <p className="cloze-notice">{notice}</p>}

        {!resolved ? (
          <form className="cloze-form" onSubmit={handleSubmit}>
            <input
              ref={inputRef}
              className="cloze-input"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (notice) setNotice(null);
              }}
              placeholder={`输入空缺词（${q.answer.length} 个字母）`}
              autoFocus
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="done"
              aria-label={`填入空缺词，共 ${q.answer.length} 个字母`}
            />
            <div className="cloze-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleHint}
                disabled={hints >= q.answer.length - 1}
              >
                <Lightbulb size={15} /> 提示字母
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowMeaning(true)}
                disabled={showMeaning}
              >
                <BookOpen size={15} /> 提示词义
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={handleReveal}>
                <Eye size={15} /> 揭晓答案
              </button>
              <button type="submit" className="btn btn-primary" disabled={!value.trim()}>
                确认 <kbd>Enter</kbd>
              </button>
            </div>
          </form>
        ) : (
          <div className={`cloze-result ${resolved.status === "correct" ? "is-correct" : "is-revealed"}`}>
            <div className="cloze-result-head">
              <div>
                <strong>{resolved.status === "correct" ? "填对了！" : "记住这个词"}</strong>
                <p className="cloze-result-word">
                  <b lang="en">{q.answer}</b>
                  {q.answer.toLowerCase() !== q.headword.toLowerCase() && (
                    <span className="cloze-result-lemma">（原形：{q.headword}）</span>
                  )}
                  <span> · {q.zhMeaning}</span>
                </p>
              </div>
              <div className="cloze-result-links">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => openWord(q.wordId)}>
                  <BookOpen size={14} /> 查看词条
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() =>
                    go({ page: "quests", id: q.occ.questId, step: q.occ.stepIndex, line: q.occ.lineId })
                  }
                >
                  <ExternalLink size={14} /> 剧情上下文
                </button>
              </div>
            </div>
            <button type="button" className="btn btn-primary btn-xl cloze-next-btn" onClick={advanceNext} autoFocus>
              {idx + 1 >= questions.length ? "查看本轮结果" : "下一句"} <ArrowRight size={19} />
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function TypingRound({ mode, entries, onExit, onAgain }: { mode: "word" | "sentence" | "dictation"; entries: Entry[]; onExit: () => void; onAgain: () => void }) {
  const atlas = useAtlas();
  const settings = useStore((s) => s.settings);
  const [i, setI] = useState(0);
  const [value, setValue] = useState("");
  // Running totals live in a ref so every keystroke is counted exactly once.
  const totalsRef = useRef({ typed: 0, correct: 0, accepted: 0, ms: 0 });
  const [totals, setTotals] = useState(totalsRef.current);
  const [done, setDone] = useState(false);
  const started = useRef<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const e = entries[i];
  const target = mode === "word" ? e.w : e.ex[0].en;

  useEffect(() => {
    setValue("");
    started.current = null;
    input.current?.focus();
    if (mode === "dictation") void play(atlas.audio(e, "ex"), e.ex[0].en, settings.accent);
    if (mode === "word" && settings.autoplay) void play(atlas.audio(e, settings.accent), e.w, settings.accent);
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stopAudio(), []);

  const onChange = (next: string) => {
    if (done) return;
    if (started.current === null && next) started.current = performance.now();
    const d = typingDelta(value, next, target);
    if (settings.sfx && d.total > 0) void cue("key");
    const t = totalsRef.current;
    totalsRef.current = { ...t, typed: t.typed + d.total, correct: t.correct + d.correct };
    setTotals(totalsRef.current);
    setValue(next);
    if (clean(next).length >= clean(target).length && same(next.trimEnd(), target)) finishItem(next);
  };

  const finishItem = (final: string) => {
    const ms = started.current ? performance.now() - started.current : 0;
    const accepted = correctCharacterCount(final, target);
    if (settings.sfx) void cue("correct");
    const t = totalsRef.current;
    const nt = { ...t, accepted: t.accepted + accepted, ms: t.ms + ms };
    totalsRef.current = nt;
    setTotals(nt);
    if (i + 1 >= entries.length) {
      setDone(true);
      const m = typingMetrics(nt.correct, nt.typed, nt.accepted, nt.ms);
      store.progress((p) => ({ ...p, typing: [...p.typing, { at: Date.now(), mode, items: entries.length, wpm: m.wpm, accuracy: m.accuracy }].slice(-500) }));
    } else window.setTimeout(() => setI(i + 1), 260);
  };

  const m = typingMetrics(totals.correct, totals.typed, totals.accepted, totals.ms);
  const chars = Array.from(target);
  const typed = Array.from(value);

  if (done)
    return (
      <div className="page practice">
        <section className="panel typing-done">
          <p className="eyebrow">本轮完成</p>
          <h1 className="display">
            {m.wpm} <small>WPM</small>
          </h1>
          <p className="lede">准确率 {m.accuracy}% · {entries.length} 项</p>
          <div className="summary-actions">
            <button className="btn btn-ghost" onClick={onExit}>
              返回
            </button>
            <button className="btn btn-primary btn-xl" onClick={onAgain} autoFocus>
              <RotateCcw size={18} /> 再来一轮
            </button>
          </div>
        </section>
      </div>
    );

  return (
    <div className="page practice typing">
      <header className="typing-top">
        <button className="btn btn-ghost" onClick={onExit}>
          结束
        </button>
        <AmbiencePicker />
        <div className="learn-progress">
          <span style={{ width: `${(i / entries.length) * 100}%` }} />
        </div>
        <span className="typing-meter">
          <b>{m.wpm}</b> WPM · <b>{m.accuracy}%</b>
        </span>
      </header>
      <section className="typing-stage" onClick={() => input.current?.focus()}>
        {mode === "word" && (
          <div className="typing-cue">
            <Illustration src={atlas.img(e)} word={e.w} topic={0} eager />
            <p>
              <span className="pos">{e.senses[0].pos}</span> {e.senses[0].zh}
            </p>
          </div>
        )}
        {mode !== "word" && (
          <p className="typing-zh">
            {mode === "dictation" && (
              <button className="link" onClick={() => play(atlas.audio(e, "ex"), e.ex[0].en, settings.accent)}>
                再听一遍
              </button>
            )}
            {e.ex[0].zh}
          </p>
        )}
        <p className={`typing-text ${mode === "word" ? "is-word" : ""} ${mode === "dictation" ? "is-hidden" : ""}`} lang="en" aria-hidden="true">
          {chars.map((ch, k) => {
            const t = typed[k];
            const cls = t === undefined ? (k === typed.length ? "is-caret" : "") : same(t, ch) ? "is-ok" : "is-bad";
            const show = mode === "dictation" && t === undefined ? (ch === " " ? " " : /[A-Za-z]/.test(ch) ? "·" : ch) : ch;
            return (
              <span key={k} className={cls}>
                {show}
              </span>
            );
          })}
        </p>
        <input
          ref={input}
          className="typing-input"
          value={value}
          onChange={(ev) => onChange(ev.target.value)}
          autoFocus
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          aria-label="在这里输入"
        />
        <p className="muted typing-help">
          {mode === "dictation" ? "听不清可以点「再听一遍」。" : "直接开始输入，全部正确后自动进入下一项。"} 第 {i + 1}/{entries.length} 项
        </p>
      </section>
    </div>
  );
}
