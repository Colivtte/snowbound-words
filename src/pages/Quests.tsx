import {
  ArrowLeft,
  AudioWaveform,
  BookMarked,
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  Headphones,
  List,
  LocateFixed,
  Moon,
  Pause,
  Play,
  PlayCircle,
  Repeat1,
  Search,
  Share2,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import { stopAudio } from "../lib/audio";
import { clearQuestMediaSession, setQuestMediaSession } from "../lib/mediaSession";
import {
  decodeOggToAudioBuffer,
  isOggUrl,
  prefetchOggUrl,
  startAudioBufferPlayback,
  SUPPORTS_NATIVE_OGG,
  type BufferPlaybackHandle,
} from "../lib/oggAudio";
import { go, openWord, type Route } from "../lib/router";
import { duck, getAudioContext } from "../lib/sound";
import { loadQuest, loadQuestIndex } from "../quests/data";
import { buildEarLessonFromQuestLine, type EarLesson } from "../quests/earOpener";
import { formatRelativeTime, saveQuestProgress, useQuestProgress } from "../quests/progress";
import { toggleSavedQuestLine, useSavedQuestLines } from "../quests/savedLines";
import {
  consumeSleepTimerStepEnd,
  formatSleepRemaining,
  registerSleepTimerExpire,
  setSleepTimerPreset,
  setSleepTimerStopAmbience,
  useSleepTimer,
  type SleepTimerPreset,
} from "../quests/sleepTimer";
import type { QuestData, QuestIndex, QuestLine, QuestStep, QuestWordMatch } from "../quests/types";
import { buildSession } from "../store/session";
import { isMastered } from "../store/srs";
import { store, toggleBookmark, useStore } from "../store/store";
import { shareQuoteCard } from "../ui/shareQuote";
import { EarOpener } from "../ui/EarOpener";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";

type DisplayMode = "bilingual" | "en" | "zh";
type PendingPlay = { questId: string; step: number; from: "first" | "last"; lineId?: string };

const RATES = [0.75, 1, 1.25, 1.5] as const;
const AUTO_ADVANCE_KEY = "word-atlas:quest-auto-advance";
const CEFR_FILTERS = [
  { label: "全部", min: 0 },
  { label: "B1+", min: 2 },
  { label: "B2+", min: 3 },
  { label: "C1+", min: 4 },
  { label: "关闭", min: 99 },
] as const;

/** Reuse one unlocked HTMLAudioElement across lines, steps, and episodes so mobile browsers keep autoplay alive. */
let sharedQuestAudio: HTMLAudioElement | null = null;
let pendingQuestPlay: PendingPlay | null = null;

function getQuestAudio(): HTMLAudioElement {
  if (!sharedQuestAudio) {
    sharedQuestAudio = new Audio();
    sharedQuestAudio.preload = "auto";
  }
  return sharedQuestAudio;
}

function readAutoAdvance(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_ADVANCE_KEY);
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

function getPlayableLines(step: QuestStep | null | undefined, voicedOnly: boolean): QuestLine[] {
  if (!step) return [];
  const onlyVoiced = voicedOnly && step.voicedCount > 0;
  return step.lines.filter((l) => l.kind === "dialogue" && (onlyVoiced ? !!l.audioUrl : !!(l.audioUrl || l.en)));
}

export function QuestsPage({ route }: { route: Extract<Route, { page: "quests" }> }) {
  const [index, setIndex] = useState<QuestIndex | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadQuestIndex().then(setIndex, (e: Error) => setError(e.message));
  }, []);

  if (error) {
    return (
      <div className="q-page">
        <div className="q-empty">
          <p>{error}</p>
        </div>
      </div>
    );
  }
  if (!index) {
    return (
      <div className="q-page q-loading">
        <span className="spinner" />
      </div>
    );
  }

  if (route.id) {
    return (
      <QuestReaderView
        questId={route.id}
        quests={index.quests}
        initialStep={route.step}
        focusLineId={route.line}
      />
    );
  }

  return <QuestListView index={index} />;
}

/* ---------- Quest Directory + Dialogue Search ---------- */

function QuestListView({ index }: { index: QuestIndex }) {
  const [query, setQuery] = useState("");
  const [actFilter, setActFilter] = useState<"all" | "act5" | "act6" | "act7" | "act8">("all");
  const [loadedQuests, setLoadedQuests] = useState<QuestData[]>([]);
  const questProgress = useQuestProgress();
  const lastHeard = useMemo(() => {
    const last = questProgress.last;
    if (!last) return null;
    const match = index.quests.find((q) => q.id === last.questId);
    return match ? { entry: last, meta: match } : null;
  }, [questProgress.last, index.quests]);

  // Preload all quests so instant full-text dialogue search spans every chapter
  useEffect(() => {
    let live = true;
    Promise.all(index.quests.map((q) => loadQuest(q.id).catch(() => null))).then((list) => {
      if (live) setLoadedQuests(list.filter((x): x is QuestData => !!x));
    });
    return () => {
      live = false;
    };
  }, [index]);

  const trimmed = query.trim().toLowerCase();

  const matchedLines = useMemo(() => {
    if (!trimmed || !loadedQuests.length) return [];
    const scopeQuests =
      actFilter === "all" ? loadedQuests : loadedQuests.filter((q) => q.act === actFilter);
    const hits: { quest: QuestData; step: QuestStep; line: QuestLine }[] = [];
    for (const quest of scopeQuests) {
      for (const step of quest.steps) {
        for (const line of step.lines) {
          if (
            line.en.toLowerCase().includes(trimmed) ||
            line.zh.toLowerCase().includes(trimmed) ||
            line.speakerEn.toLowerCase().includes(trimmed) ||
            line.speakerZh.toLowerCase().includes(trimmed)
          ) {
            hits.push({ quest, step, line });
            if (hits.length >= 80) return hits;
          }
        }
      }
    }
    return hits;
  }, [trimmed, loadedQuests, actFilter]);

  const filteredQuests = useMemo(() => {
    const byAct =
      actFilter === "all" ? index.quests : index.quests.filter((q) => q.act === actFilter);
    if (!trimmed) return byAct;
    return byAct.filter(
      (q) =>
        q.titleZh.toLowerCase().includes(trimmed) ||
        q.titleEn.toLowerCase().includes(trimmed) ||
        q.chapterZh.toLowerCase().includes(trimmed) ||
        q.descriptionZh.toLowerCase().includes(trimmed) ||
        q.characters.some((c) => c.en.toLowerCase().includes(trimmed) || c.zh.toLowerCase().includes(trimmed)),
    );
  }, [index.quests, trimmed, actFilter]);

  const act5Count = useMemo(() => index.quests.filter((q) => q.act === "act5").length, [index.quests]);
  const act6Count = useMemo(() => index.quests.filter((q) => q.act === "act6").length, [index.quests]);
  const act7Count = useMemo(() => index.quests.filter((q) => q.act === "act7").length, [index.quests]);
  const act8Count = useMemo(() => index.quests.filter((q) => q.act === "act8").length, [index.quests]);

  return (
    <div className="q-page">
      <header className="q-hero">
        <p className="eyebrow">原语剧情 · 让每个单词都有来处</p>
        <h1 className="display">任务剧情与原声精听</h1>
        <p className="q-sub">
          在真实的《原神》双语剧情台词与官方英文配音中沉浸学习；点击台词中任意高亮词即可查释义、看插画并加入 FSRS 间隔复习。
        </p>

        <div className="q-search">
          <Search size={18} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索任务、角色名或任意中英文台词（如 Esoptron / 圣土化 / retribution）..."
            aria-label="搜索任务或台词"
          />
          {query && (
            <button className="icon-btn" onClick={() => setQuery("")} aria-label="清空搜索">
              <X size={16} />
            </button>
          )}
        </div>
      </header>

      {!trimmed && lastHeard && (
        <section className="q-resume-card" aria-label="继续上次精听">
          <div className="q-resume-body">
            <div className="q-resume-meta">
              <span className="chip chip-ochre">继续上次精听</span>
              <span className="q-resume-time">{formatRelativeTime(lastHeard.entry.updatedAt)}</span>
              <span className="q-resume-step">
                步骤 {lastHeard.entry.step}/{lastHeard.meta.stats.steps} · {lastHeard.entry.stepTitleZh}
              </span>
            </div>
            <h2 className="q-resume-title">{lastHeard.meta.titleZh}</h2>
            {lastHeard.entry.lineEn && (
              <p className="q-resume-quote">
                {lastHeard.entry.speakerZh && <b>{lastHeard.entry.speakerZh}：</b>}
                <span lang="en">{lastHeard.entry.lineEn}</span>
              </p>
            )}
          </div>
          <div className="q-resume-actions">
            <button
              className="btn btn-primary"
              onClick={() => {
                getAudioContext();
                pendingQuestPlay = {
                  questId: lastHeard.entry.questId,
                  step: lastHeard.entry.step,
                  from: "first",
                  lineId: lastHeard.entry.lineId,
                };
                go({
                  page: "quests",
                  id: lastHeard.entry.questId,
                  step: lastHeard.entry.step,
                  line: lastHeard.entry.lineId,
                });
              }}
            >
              <Play size={16} /> 继续播放
            </button>
            <button
              className="btn btn-ghost"
              onClick={() =>
                go({
                  page: "quests",
                  id: lastHeard.entry.questId,
                  step: lastHeard.entry.step,
                  line: lastHeard.entry.lineId,
                })
              }
            >
              打开阅读
            </button>
          </div>
        </section>
      )}

      {trimmed && matchedLines.length > 0 && (
        <section className="q-hits">
          <div className="q-section-head">
            <h2 className="eyebrow">命中的剧情台词（前 {matchedLines.length} 条）</h2>
          </div>
          <ul className="q-hit-list">
            {matchedLines.map(({ quest, step, line }) => (
              <li key={line.id}>
                <button
                  className="q-hit-card"
                  onClick={() =>
                    go({ page: "quests", id: quest.id, step: step.index, line: line.id })
                  }
                >
                  <div className="q-hit-meta">
                    <span className="chip chip-ochre">{quest.titleZh}</span>
                    <span className="chip">{step.titleZh}</span>
                    {line.speakerZh && (
                      <span className="q-hit-speaker">
                        {line.speakerEn} · {line.speakerZh}
                      </span>
                    )}
                    {line.audioUrl && (
                      <span className="q-voiced-dot" title="含原声配音">
                        <Volume2 size={13} />
                      </span>
                    )}
                  </div>
                  <p className="q-hit-en" lang="en">
                    {line.en}
                  </p>
                  {line.zh && <p className="q-hit-zh">{line.zh}</p>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="q-list">
        <div className="q-section-head">
          <h2 className="eyebrow">任务目录 · {filteredQuests.length} 个任务</h2>
          <div className="q-filter-group" role="tablist" aria-label="按幕次筛选">
            <button
              className={`q-pill ${actFilter === "all" ? "is-on" : ""}`}
              onClick={() => setActFilter("all")}
            >
              全部 ({index.quests.length})
            </button>
            {act5Count > 0 && (
              <button
                className={`q-pill ${actFilter === "act5" ? "is-on" : ""}`}
                onClick={() => setActFilter("act5")}
              >
                第五幕 · 坏灭肇始之时 ({act5Count})
              </button>
            )}
            {act6Count > 0 && (
              <button
                className={`q-pill ${actFilter === "act6" ? "is-on" : ""}`}
                onClick={() => setActFilter("act6")}
              >
                第六幕 · 寄自彼岸的昨日 ({act6Count})
              </button>
            )}
            {act7Count > 0 && (
              <button
                className={`q-pill ${actFilter === "act7" ? "is-on" : ""}`}
                onClick={() => setActFilter("act7")}
              >
                第七幕 · 致无垢的黎明 ({act7Count})
              </button>
            )}
            {act8Count > 0 && (
              <button
                className={`q-pill ${actFilter === "act8" ? "is-on" : ""}`}
                onClick={() => setActFilter("act8")}
              >
                第八幕 · 她所眷爱的世界 ({act8Count})
              </button>
            )}
          </div>
        </div>

        <div className="q-grid">
          {filteredQuests.map((q) => {
            const saved = questProgress.byQuest[q.id];
            const openQuest = () =>
              go({
                page: "quests",
                id: q.id,
                step: saved?.step ?? 1,
                line: saved?.lineId,
              });
            return (
              <article
                key={q.id}
                className="q-card"
                onClick={openQuest}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openQuest();
                  }
                }}
              >
                <div className="q-card-top">
                  <span className="chip chip-ochre">{q.categoryLabel}</span>
                  <span className="chip">v{q.version}</span>
                  {saved && (
                    <span className="chip q-progress-pill">
                      上次 · 步骤 {saved.step}/{q.stats.steps}
                    </span>
                  )}
                  <span className="q-card-region">{q.region}</span>
                </div>
                <h3 className="q-card-title">{q.titleZh}</h3>
                <p className="q-card-en" lang="en">
                  {q.titleEn} · {q.chapterEn}
                </p>
                <p className="q-card-desc">{q.descriptionZh}</p>

                <div className="q-card-chars">
                  {q.characters.slice(0, 8).map((c) => (
                    <span key={c.en} className="q-char-tag">
                      {c.zh}
                    </span>
                  ))}
                  {q.characters.length > 8 && <span className="q-char-tag">+{q.characters.length - 8}</span>}
                </div>

                <footer className="q-card-foot">
                  <div className="q-card-metrics">
                    <span>
                      <Headphones size={14} />{" "}
                      {q.stats.voiced > 0 ? `${q.stats.voiced} 句原声` : `${q.stats.lines} 句双语 · 系统朗读`}
                    </span>
                    <span>
                      <BookMarked size={14} /> {q.stats.uniqueWords} 个联动词
                    </span>
                    <span>{q.stats.steps} 个步骤</span>
                  </div>
                  <span className="btn btn-primary q-card-cta">
                    {saved ? "继续精听" : "进入精听"} <Play size={15} />
                  </span>
                </footer>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/* ---------- Quest Reader + Audio Player + Vocab Drawer ---------- */

function QuestReaderView({
  questId,
  quests,
  initialStep,
  focusLineId,
}: {
  questId: string;
  quests: QuestIndex["quests"];
  initialStep?: number;
  focusLineId?: string;
}) {
  const atlas = useAtlas();
  const cards = useStore((s) => s.progress.cards);
  const bookmarks = useStore((s) => s.progress.bookmarks);

  const [quest, setQuest] = useState<QuestData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState<number>(initialStep ?? 1);
  const [displayMode, setDisplayMode] = useState<DisplayMode>("bilingual");
  const [minCefr, setMinCefr] = useState<number>(2); // default B1+
  const [voicedOnly, setVoicedOnly] = useState<boolean>(false);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(readAutoAdvance);
  const [peekedLines, setPeekedLines] = useState<Record<string, boolean>>({});
  const [stepSheetOpen, setStepSheetOpen] = useState(false);
  const [vocabSheetOpen, setVocabSheetOpen] = useState(false);
  const [sleepSheetOpen, setSleepSheetOpen] = useState(false);
  const [earLesson, setEarLesson] = useState<EarLesson | null>(null);
  const savedLines = useSavedQuestLines();
  const savedLineIds = useMemo(() => new Set(savedLines.map((x) => x.lineId)), [savedLines]);
  const sleepTimer = useSleepTimer();

  // Audio playback state
  const [playingLineId, setPlayingLineId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [continuous, setContinuous] = useState(false);
  const [repeatOne, setRepeatOne] = useState(false);
  const [rateIdx, setRateIdx] = useState(1); // 1.0x
  const rate = RATES[rateIdx];

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const bufferHandleRef = useRef<BufferPlaybackHandle | null>(null);
  const ttsWatchdogRef = useRef<number | null>(null);
  const playSeqRef = useRef(0);
  const locateFlashTimerRef = useRef<number | null>(null);
  const [activeLineOffscreen, setActiveLineOffscreen] = useState(false);
  const pendingPlayRef = useRef<PendingPlay | null>(null);
  const isPlayingRef = useRef(isPlaying);
  const continuousRef = useRef(continuous);
  const repeatOneRef = useRef(repeatOne);
  const autoAdvanceRef = useRef(autoAdvance);
  const voicedOnlyRef = useRef(voicedOnly);
  const rateRef = useRef(rate);
  isPlayingRef.current = isPlaying;
  continuousRef.current = continuous;
  repeatOneRef.current = repeatOne;
  autoAdvanceRef.current = autoAdvance;
  voicedOnlyRef.current = voicedOnly;
  rateRef.current = rate;

  const { prevQuest, nextQuest } = useMemo(() => {
    const idx = quests.findIndex((q) => q.id === questId);
    return {
      prevQuest: idx > 0 ? quests[idx - 1] : null,
      nextQuest: idx >= 0 && idx < quests.length - 1 ? quests[idx + 1] : null,
    };
  }, [quests, questId]);

  const toggleAutoAdvance = useCallback(() => {
    setAutoAdvance((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(AUTO_ADVANCE_KEY, next ? "1" : "0");
      } catch {
        /* ignore storage failures */
      }
      toast(next ? "已开启自动连播下一节 / 下一集" : "已关闭自动跳转下一节");
      return next;
    });
  }, []);

  useEffect(() => {
    let live = true;
    setError(null);
    setQuest(null);
    setPlayingLineId(null);
    setPeekedLines({});
    setStepIndex(initialStep ?? 1);
    if (!focusLineId) window.scrollTo(0, 0);
    loadQuest(questId).then(
      (data) => {
        if (!live) return;
        setQuest(data);
        if (!focusLineId) {
          requestAnimationFrame(() => window.scrollTo(0, 0));
        }
      },
      (e: Error) => {
        if (live) setError(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, [questId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (initialStep && initialStep !== stepIndex) {
      setStepIndex(initialStep);
    }
  }, [initialStep]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentStep = useMemo(() => {
    if (!quest || quest.id !== questId) return null;
    return quest.steps.find((s) => s.index === stepIndex) ?? quest.steps[0] ?? null;
  }, [quest, questId, stepIndex]);

  const effectiveVoicedOnly = voicedOnly && (currentStep?.voicedCount ?? 0) > 0;
  voicedOnlyRef.current = effectiveVoicedOnly;

  const visibleLines = useMemo(() => {
    if (!currentStep) return [];
    return effectiveVoicedOnly ? currentStep.lines.filter((l) => !!l.audioUrl) : currentStep.lines;
  }, [currentStep, effectiveVoicedOnly]);

  const playableLines = useMemo(
    () => getPlayableLines(currentStep, effectiveVoicedOnly),
    [currentStep, effectiveVoicedOnly],
  );

  const stopPlayback = useCallback(() => {
    playSeqRef.current++;
    if (ttsWatchdogRef.current !== null) {
      window.clearTimeout(ttsWatchdogRef.current);
      ttsWatchdogRef.current = null;
    }
    if (bufferHandleRef.current) {
      bufferHandleRef.current.stop();
      bufferHandleRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    duck(false);
    setIsPlaying(false);
  }, []);

  useEffect(
    () => () => {
      stopPlayback();
      clearQuestMediaSession();
      if (locateFlashTimerRef.current !== null) {
        window.clearTimeout(locateFlashTimerRef.current);
        locateFlashTimerRef.current = null;
      }
    },
    [stopPlayback],
  );

  // Sleep timer expiry: pause quest playback and optionally fade out ambience
  useEffect(
    () =>
      registerSleepTimerExpire(({ stopAmbience, reason }) => {
        stopPlayback();
        clearQuestMediaSession();
        if (stopAmbience && store.get().settings.ambience !== "off") {
          store.settings({ ambience: "off" });
        }
        toast(reason === "step" ? "本节已播完，睡眠定时已自动停止" : "睡眠定时已到，已自动停止播放", "ok");
      }),
    [stopPlayback],
  );

  // Track whether the active dialogue line is outside the visible reading area (purely for highlighting the one-shot 追踪 button)
  useEffect(() => {
    if (!playingLineId || !quest) {
      setActiveLineOffscreen(false);
      return;
    }
    const el = document.getElementById(`line-${playingLineId}`);
    if (!el || typeof IntersectionObserver === "undefined") {
      setActiveLineOffscreen(false);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setActiveLineOffscreen(!entry.isIntersecting);
      },
      { rootMargin: "-72px 0px -156px 0px", threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [playingLineId, quest, stepIndex, voicedOnly]);

  // One-shot jump back to the currently playing line (never locks or hijacks user scrolling)
  const locateActiveLine = useCallback(() => {
    if (!playingLineId) return;
    const el = document.getElementById(`line-${playingLineId}`);
    if (!el) {
      toast("当前播放语音不在当前列表中");
      return;
    }
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.remove("is-flash");
    void el.offsetWidth;
    el.classList.add("is-flash");
    if (locateFlashTimerRef.current !== null) {
      window.clearTimeout(locateFlashTimerRef.current);
    }
    locateFlashTimerRef.current = window.setTimeout(() => {
      el.classList.remove("is-flash");
      locateFlashTimerRef.current = null;
    }, 1600);
  }, [playingLineId]);

  // Update playback rate live for both HTMLAudioElement and Web Audio buffer playback
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
    if (bufferHandleRef.current) {
      bufferHandleRef.current.setRate(rate);
    }
  }, [rate]);

  // Keep the active step tab centered horizontally inside the step strip without vertically scrolling the page
  useEffect(() => {
    const strip = document.querySelector<HTMLElement>(".q-steps-strip");
    const tab = strip?.querySelector<HTMLElement>(`.q-step-tab[data-step="${stepIndex}"]`);
    if (strip && tab) {
      const targetLeft = tab.offsetLeft - (strip.clientWidth - tab.clientWidth) / 2;
      strip.scrollTo({ left: Math.max(0, targetLeft), behavior: "smooth" });
    }
  }, [stepIndex, questId, quest]);

  // Remember the active quest & step so returning to the Quests tab resumes right where the user left off
  useEffect(() => {
    if (!quest || quest.id !== questId || !currentStep) return;
    saveQuestProgress(
      {
        questId: quest.id,
        questTitleZh: quest.titleZh,
        step: currentStep.index,
        totalSteps: quest.steps.length,
        stepTitleZh: currentStep.titleZh,
      },
      { preserveLineIfSameStep: true },
    );
  }, [quest, questId, currentStep]);

  // Scroll to focused line from search / EntryView / Resume deep link
  useEffect(() => {
    if (!focusLineId || !quest) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`line-${focusLineId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("is-flash");
        window.setTimeout(() => el.classList.remove("is-flash"), 2000);
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [focusLineId, quest, stepIndex]);

  const switchStep = useCallback(
    (idx: number, opts?: { autoPlay?: boolean; from?: "first" | "last" }) => {
      const shouldAutoPlay = opts?.autoPlay ?? (isPlayingRef.current || continuousRef.current);
      if (shouldAutoPlay) getAudioContext();
      stopPlayback();
      setPlayingLineId(null);
      setPeekedLines({});
      if (shouldAutoPlay) {
        pendingPlayRef.current = { questId, step: idx, from: opts?.from ?? "first" };
      } else {
        pendingPlayRef.current = null;
      }
      setStepIndex(idx);
      go({ page: "quests", id: questId, step: idx }, null, true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [questId, stopPlayback],
  );

  const switchQuest = useCallback(
    (targetQuestId: string, opts?: { autoPlay?: boolean; step?: number; from?: "first" | "last" }) => {
      const targetStep = opts?.step ?? 1;
      const shouldAutoPlay = opts?.autoPlay ?? (isPlayingRef.current || continuousRef.current);
      if (shouldAutoPlay) getAudioContext();
      stopPlayback();
      setPlayingLineId(null);
      setPeekedLines({});
      if (shouldAutoPlay) {
        const pending: PendingPlay = { questId: targetQuestId, step: targetStep, from: opts?.from ?? "first" };
        pendingPlayRef.current = pending;
        pendingQuestPlay = pending;
      } else {
        pendingPlayRef.current = null;
        pendingQuestPlay = null;
      }
      go({ page: "quests", id: targetQuestId, step: targetStep });
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [stopPlayback],
  );

  // Keep latest state in refs so async audio.onended callbacks never read stale closures
  const latestRef = useRef({
    quest,
    currentStep,
    playableLines,
    nextQuest,
    switchStep,
    switchQuest,
  });
  latestRef.current = { quest, currentStep, playableLines, nextQuest, switchStep, switchQuest };

  const playLine = useCallback(
    (line: QuestLine, autoContinue: boolean) => {
      // Unlock shared Web Audio synchronously inside user gesture (critical for iPhone Safari!)
      getAudioContext();
      stopAudio(); // stop any Word Atlas word audio
      stopPlayback();

      const seq = ++playSeqRef.current;
      setPlayingLineId(line.id);
      setContinuous(autoContinue);
      continuousRef.current = autoContinue;
      setIsPlaying(true);
      duck(true);

      // Intentionally do NOT force-scroll here so users can freely read other lines while listening;
      // the dock's one-shot 「追踪」 button jumps back to the playing line on demand.

      // Persist exact playback progress (quest + step + dialogue line) for 1-tap resume
      const curQuest = latestRef.current.quest;
      const curStep = latestRef.current.currentStep;
      if (curQuest && curStep) {
        saveQuestProgress({
          questId: curQuest.id,
          questTitleZh: curQuest.titleZh,
          step: curStep.index,
          totalSteps: curQuest.steps.length,
          stepTitleZh: curStep.titleZh,
          lineId: line.id,
          speakerZh: line.speakerZh || line.speakerEn || undefined,
          lineEn: line.en.length > 120 ? `${line.en.slice(0, 118)}…` : line.en,
        });
      }

      // Prefetch & WASM-decode the next OGG line on Safari/iOS while current line plays
      if (autoContinue) {
        const curLines = latestRef.current.playableLines;
        const curIdx = curLines.findIndex((x) => x.id === line.id);
        const upcoming = curIdx >= 0 ? curLines[curIdx + 1] : undefined;
        if (upcoming?.audioUrl) {
          prefetchOggUrl(upcoming.audioUrl);
        } else if (latestRef.current.quest && latestRef.current.currentStep) {
          const nextStep = latestRef.current.quest.steps.find(
            (s) => s.index > latestRef.current.currentStep!.index && getPlayableLines(s, voicedOnlyRef.current).length > 0,
          );
          const firstNext = nextStep ? getPlayableLines(nextStep, voicedOnlyRef.current)[0] : undefined;
          prefetchOggUrl(firstNext?.audioUrl);
        }
      }

      const onFinish = () => {
        if (seq !== playSeqRef.current) return;
        if (ttsWatchdogRef.current !== null) {
          window.clearTimeout(ttsWatchdogRef.current);
          ttsWatchdogRef.current = null;
        }
        if (repeatOneRef.current) {
          playLine(line, continuousRef.current);
          return;
        }
        if (continuousRef.current) {
          const {
            playableLines: curLines,
            quest: curQuest,
            currentStep: curStep,
            nextQuest: curNextQuest,
            switchStep: doSwitchStep,
            switchQuest: doSwitchQuest,
          } = latestRef.current;
          const idx = curLines.findIndex((x) => x.id === line.id);
          const next = idx >= 0 ? curLines[idx + 1] : undefined;
          if (next) {
            playLine(next, true);
            return;
          }
          // Reached end of current step: honor "播完本节停" sleep timer before auto-advancing
          if (consumeSleepTimerStepEnd()) {
            return;
          }
          // Reached end of current step: auto-advance to next playable step or next episode
          if (autoAdvanceRef.current && curQuest && curStep) {
            const nextStep = curQuest.steps.find(
              (s) => s.index > curStep.index && getPlayableLines(s, voicedOnlyRef.current).length > 0,
            );
            if (nextStep) {
              toast(`自动进入步骤 ${nextStep.index} · ${nextStep.titleZh}`);
              doSwitchStep(nextStep.index, { autoPlay: true, from: "first" });
              return;
            }
            if (curNextQuest) {
              toast(`自动进入下一集 · ${curNextQuest.titleZh}`);
              doSwitchQuest(curNextQuest.id, { autoPlay: true, step: 1, from: "first" });
              return;
            }
            toast("本系列全部剧情已播放完毕");
          }
        }
        duck(false);
        setIsPlaying(false);
      };

      const speakFallback = () => {
        if (seq !== playSeqRef.current) return;
        const synth = window.speechSynthesis;
        if (!synth) {
          if (continuousRef.current) {
            ttsWatchdogRef.current = window.setTimeout(onFinish, 350);
          } else {
            duck(false);
            setIsPlaying(false);
          }
          return;
        }
        const u = new SpeechSynthesisUtterance(line.en);
        u.lang = "en-US";
        u.rate = rateRef.current;
        u.onend = () => onFinish();
        u.onerror = () => {
          if (seq !== playSeqRef.current) return;
          if (continuousRef.current) {
            ttsWatchdogRef.current = window.setTimeout(onFinish, 350);
          } else {
            duck(false);
            setIsPlaying(false);
          }
        };
        const maxMs = Math.max(4500, Math.round((line.en.length * 135) / Math.max(0.75, rateRef.current)));
        ttsWatchdogRef.current = window.setTimeout(() => {
          if (seq === playSeqRef.current) onFinish();
        }, maxMs);
        synth.speak(u);
      };

      const playViaWasmWebAudio = (url: string) => {
        void decodeOggToAudioBuffer(url)
          .then((buffer) => {
            if (seq !== playSeqRef.current) return;
            bufferHandleRef.current = startAudioBufferPlayback(buffer, rateRef.current, () => {
              bufferHandleRef.current = null;
              onFinish();
            });
          })
          .catch(() => {
            if (seq !== playSeqRef.current) return;
            toast("原声加载失败，请检查网络连接");
            speakFallback();
          });
      };

      if (line.audioUrl) {
        if (!SUPPORTS_NATIVE_OGG && isOggUrl(line.audioUrl)) {
          // iPhone / iPad / Safari: decode .ogg in WASM and play via unlocked shared AudioContext
          playViaWasmWebAudio(line.audioUrl);
        } else {
          // Android / Desktop Chrome/Edge/Firefox: synchronous native <audio> play (preserves gesture token!)
          const audio = getQuestAudio();
          audio.onended = null;
          audio.onerror = null;
          audio.src = line.audioUrl;
          audio.playbackRate = rateRef.current;
          audioRef.current = audio;
          let fallbackTriggered = false;
          const handleNativeFailure = () => {
            if (fallbackTriggered || seq !== playSeqRef.current) return;
            fallbackTriggered = true;
            audio.onended = null;
            audio.onerror = null;
            audioRef.current = null;
            if (isOggUrl(line.audioUrl!)) {
              playViaWasmWebAudio(line.audioUrl!);
            } else {
              speakFallback();
            }
          };
          audio.onended = () => onFinish();
          audio.onerror = handleNativeFailure;
          audio.play().catch((err: unknown) => {
            if (seq !== playSeqRef.current) return;
            if (err instanceof DOMException && err.name === "NotAllowedError") {
              fallbackTriggered = true;
              audio.onended = null;
              audio.onerror = null;
              audioRef.current = null;
              duck(false);
              setIsPlaying(false);
              toast("请轻点播放按钮以继续收听");
              return;
            }
            handleNativeFailure();
          });
        }
      } else {
        speakFallback();
      }
    },
    [stopPlayback],
  );

  // Execute pending auto-play once the target step or newly loaded episode is ready
  useEffect(() => {
    const pending = pendingPlayRef.current ?? pendingQuestPlay;
    if (!pending || !quest || quest.id !== pending.questId || !currentStep) return;
    if (pending.step > 0 && currentStep.index !== pending.step) {
      if (pending.step <= quest.steps.length) return;
    }

    pendingPlayRef.current = null;
    pendingQuestPlay = null;

    if (playableLines.length > 0) {
      const target =
        (pending.lineId ? playableLines.find((l) => l.id === pending.lineId) : undefined) ??
        (pending.from === "last" ? playableLines[playableLines.length - 1] : playableLines[0]);
      playLine(target, true);
      return;
    }

    // If the landed step has no playable lines (e.g. voicedOnly mode), advance to the first playable step
    const fallbackStep =
      pending.from === "last"
        ? [...quest.steps].reverse().find((s) => getPlayableLines(s, voicedOnly).length > 0)
        : quest.steps.find((s) => getPlayableLines(s, voicedOnly).length > 0);
    if (fallbackStep && fallbackStep.index !== currentStep.index) {
      switchStep(fallbackStep.index, { autoPlay: true, from: pending.from });
    }
  }, [quest, currentStep, stepIndex, playableLines, voicedOnly, playLine, switchStep]);

  const togglePlayPause = useCallback(() => {
    getAudioContext();
    if (isPlaying) {
      if (bufferHandleRef.current) {
        bufferHandleRef.current.pause();
      } else if (audioRef.current) {
        audioRef.current.pause();
      } else if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      duck(false);
      setIsPlaying(false);
      return;
    }

    // Resume paused Web Audio buffer (iOS/Safari)
    if (bufferHandleRef.current && bufferHandleRef.current.isPaused()) {
      setContinuous(true);
      continuousRef.current = true;
      duck(true);
      bufferHandleRef.current.resume(rate);
      setIsPlaying(true);
      return;
    }

    // Resume paused native <audio> (Android/Desktop)
    if (audioRef.current && playingLineId && audioRef.current.currentTime > 0 && !audioRef.current.ended) {
      setContinuous(true);
      continuousRef.current = true;
      duck(true);
      audioRef.current.playbackRate = rate;
      audioRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          const cur = playableLines.find((l) => l.id === playingLineId) ?? playableLines[0];
          if (cur) playLine(cur, true);
        });
      return;
    }

    const startLine = playableLines.find((l) => l.id === playingLineId) ?? playableLines[0];
    if (startLine) playLine(startLine, true);
  }, [isPlaying, playingLineId, playableLines, playLine, rate]);

  const playNeighbor = useCallback(
    (delta: number) => {
      if (!quest || !currentStep) return;
      const idx = playableLines.findIndex((l) => l.id === playingLineId);
      if (idx === -1) {
        const first = playableLines[0];
        if (first) playLine(first, true);
        return;
      }
      const nextIdx = idx + delta;
      if (nextIdx >= 0 && nextIdx < playableLines.length) {
        playLine(playableLines[nextIdx], true);
        return;
      }
      if (delta > 0) {
        const nextStep = quest.steps.find(
          (s) => s.index > currentStep.index && getPlayableLines(s, voicedOnly).length > 0,
        );
        if (nextStep) {
          switchStep(nextStep.index, { autoPlay: true, from: "first" });
        } else if (nextQuest) {
          switchQuest(nextQuest.id, { autoPlay: true, step: 1, from: "first" });
        }
      } else if (delta < 0) {
        const prevStep = [...quest.steps]
          .reverse()
          .find((s) => s.index < currentStep.index && getPlayableLines(s, voicedOnly).length > 0);
        if (prevStep) {
          switchStep(prevStep.index, { autoPlay: true, from: "last" });
        } else if (prevQuest) {
          switchQuest(prevQuest.id, { autoPlay: true, step: prevQuest.stats.steps, from: "last" });
        }
      }
    },
    [quest, currentStep, playableLines, playingLineId, voicedOnly, nextQuest, prevQuest, playLine, switchStep, switchQuest],
  );

  // Unique matched words in current step
  const stepVocabIds = useMemo(() => {
    if (!currentStep) return [];
    const seen = new Map<string, number>();
    for (const l of currentStep.lines) {
      for (const w of l.words) {
        seen.set(w.id, (seen.get(w.id) ?? 0) + 1);
      }
    }
    return [...seen.entries()].map(([id, count]) => ({ id, count }));
  }, [currentStep]);

  const activeLine = useMemo(
    () => playableLines.find((l) => l.id === playingLineId) ?? null,
    [playableLines, playingLineId],
  );
  const activeLinePos = useMemo(() => {
    if (!playingLineId) return 0;
    const idx = playableLines.findIndex((l) => l.id === playingLineId);
    return idx >= 0 ? idx + 1 : 0;
  }, [playableLines, playingLineId]);

  // Sync iOS Dynamic Island & Lock Screen Now Playing widget with current quest voiceover
  useEffect(() => {
    if (!quest || !currentStep || !activeLine) return;
    setQuestMediaSession({
      title: `${activeLine.speakerZh || activeLine.speakerEn} · ${currentStep.titleZh}`,
      artist: `${quest.titleZh} · 第 ${activeLinePos}/${playableLines.length} 句`,
      playing: isPlaying,
      onPlay: () => {
        if (!isPlayingRef.current) togglePlayPause();
      },
      onPause: () => {
        if (isPlayingRef.current) togglePlayPause();
      },
      onPrev: () => playNeighbor(-1),
      onNext: () => playNeighbor(1),
    });
  }, [quest, currentStep, activeLine, activeLinePos, playableLines.length, isPlaying, togglePlayPause, playNeighbor]);

  if (error) {
    return (
      <div className="q-page">
        <div className="q-empty">
          <p>{error}</p>
          <button className="btn btn-primary" onClick={() => go({ page: "quests" })}>
            返回任务目录
          </button>
        </div>
      </div>
    );
  }
  if (!quest || !currentStep) {
    return (
      <div className="q-page q-loading">
        <span className="spinner" />
      </div>
    );
  }

  return (
    <div className="q-reader">
      {/* Top sticky reader header */}
      <header className="q-reader-head">
        <div className="q-reader-head-row">
          <button
            className="btn btn-ghost q-back-btn"
            onClick={() => {
              pendingPlayRef.current = null;
              pendingQuestPlay = null;
              stopPlayback();
              go({ page: "quests" });
            }}
          >
            <ArrowLeft size={16} /> 任务目录
          </button>

          <div className="q-reader-title">
            <h1>{quest.titleZh}</h1>
            <p lang="en">
              {quest.titleEn} · v{quest.version} · {quest.chapterZh}
            </p>
          </div>

          <a className="icon-btn" href={quest.sourceUrl} target="_blank" rel="noreferrer" title="查看 Fandom Wiki 原文">
            <ExternalLink size={17} />
          </a>
        </div>

        {/* Highlight level & voiced filter bar */}
        <div className="q-reader-toolbar">
          <div className="q-filter-group" role="group" aria-label="词汇高亮等级">
            <span className="q-filter-label">
              <Sparkles size={13} /> 词库高亮
            </span>
            {CEFR_FILTERS.map((f) => (
              <button
                key={f.label}
                className={`q-pill ${minCefr === f.min ? "is-on" : ""}`}
                onClick={() => setMinCefr(f.min)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="q-filter-group">
            <button
              className={`q-pill ${autoAdvance ? "is-on" : ""}`}
              onClick={toggleAutoAdvance}
              aria-pressed={autoAdvance}
              title="本节播完后自动跳转下一节或下一集并继续播放"
            >
              <SkipForward size={13} /> 自动连播下节
            </button>
            <button
              className={`q-pill ${voicedOnly ? "is-on" : ""}`}
              onClick={() => setVoicedOnly((v) => !v)}
              aria-pressed={voicedOnly}
            >
              <Volume2 size={13} /> 仅看有配音
            </button>
            <button
              className={`q-pill ${sleepTimer.mode !== "off" ? "is-on" : ""}`}
              onClick={() => setSleepSheetOpen(true)}
              aria-pressed={sleepTimer.mode !== "off"}
              title="设置听剧情睡眠定时关闭"
            >
              <Moon size={13} />{" "}
              {sleepTimer.mode === "minutes"
                ? formatSleepRemaining(sleepTimer.remainingMs)
                : sleepTimer.mode === "step"
                  ? "本节后停"
                  : "定时关闭"}
            </button>
          </div>
        </div>

        {/* Horizontal step tabs */}
        <div className="q-steps-strip" role="tablist" aria-label="剧情步骤">
          {quest.steps.map((s) => (
            <button
              key={s.index}
              data-step={s.index}
              role="tab"
              aria-selected={s.index === currentStep.index}
              className={`q-step-tab ${s.index === currentStep.index ? "is-on" : ""}`}
              onClick={() => switchStep(s.index)}
            >
              <em>{s.index}</em>
              <span>{s.titleZh}</span>
            </button>
          ))}
        </div>
      </header>

      {/* Current step banner */}
      <div className="q-step-banner">
        <div>
          <p className="eyebrow">
            步骤 {currentStep.index} / {quest.steps.length} ·{" "}
            {currentStep.voicedCount > 0
              ? `${currentStep.voicedCount} 句原声配音`
              : `${currentStep.lines.length} 句双语台词（原声待 Wiki 补充，当前支持系统朗读）`}
          </p>
          <h2>{currentStep.titleZh}</h2>
          <p className="q-step-banner-en" lang="en">
            {currentStep.titleEn}
          </p>
        </div>
        <button
          className="btn btn-primary"
          onClick={() => {
            const first = playableLines[0];
            if (first) playLine(first, true);
          }}
        >
          <Play size={16} /> 连播本节
        </button>
      </div>

      {/* Dialogue lines stream */}
      <ol className="q-dialogue">
        {visibleLines.map((line, lineIdx) => {
          const active = playingLineId === line.id;
          const activeNow = active && isPlaying;
          const showZh = displayMode !== "en" || !!peekedLines[line.id];
          const showEn = displayMode !== "zh";
          const nextLine = visibleLines[lineIdx + 1] ?? null;

          if (line.kind === "stage" || line.kind === "narration") {
            return (
              <li key={line.id} id={`line-${line.id}`} className={`q-stage-item q-kind-${line.kind}`}>
                {showEn && (
                  <p className="q-stage-en" lang="en">
                    {renderHighlightedText(line.en, line.words, minCefr, cards, bookmarks)}
                  </p>
                )}
                {showZh && line.zh && <p className="q-stage-zh">{line.zh}</p>}
              </li>
            );
          }

          if (line.kind === "choice") {
            return (
              <li key={line.id} id={`line-${line.id}`} className="q-choice-item">
                <span className="q-choice-badge">◇ 旅行者选项</span>
                {showEn && (
                  <p className="q-line-en" lang="en">
                    {renderHighlightedText(line.en, line.words, minCefr, cards, bookmarks)}
                  </p>
                )}
                {showZh && line.zh && <p className="q-line-zh">{line.zh}</p>}
              </li>
            );
          }

          return (
            <li
              key={line.id}
              id={`line-${line.id}`}
              className={`q-line-card ${active ? "is-active" : ""} ${activeNow ? "is-playing" : ""}`}
            >
              <div className="q-line-head">
                <div className="q-speaker">
                  <b lang="en">{line.speakerEn}</b>
                  {line.speakerZh && line.speakerZh !== line.speakerEn && <span>({line.speakerZh})</span>}
                </div>
                <div className="q-line-actions">
                  {line.audioUrl && (
                    <button
                      type="button"
                      className="q-icon-mini is-ear"
                      onClick={() => {
                        stopPlayback();
                        setEarLesson(buildEarLessonFromQuestLine(quest, currentStep, line, atlas.byId, nextLine));
                      }}
                      aria-label="进入开耳精听模式"
                      title="开耳精听（盲听 → 波形切片 → 关字幕验证）"
                    >
                      <AudioWaveform size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    className={`q-icon-mini ${savedLineIds.has(line.id) ? "is-saved" : ""}`}
                    onClick={() => {
                      const savedNow = toggleSavedQuestLine({
                        lineId: line.id,
                        questId: quest.id,
                        questTitleZh: quest.titleZh,
                        questTitleEn: quest.titleEn,
                        stepIndex: currentStep.index,
                        stepTitleZh: currentStep.titleZh,
                        speakerEn: line.speakerEn,
                        speakerZh: line.speakerZh,
                        en: line.en,
                        zh: line.zh,
                        audioUrl: line.audioUrl,
                      });
                      toast(savedNow ? "已收藏到「我的 → 收藏的剧情金句」" : "已取消台词收藏", savedNow ? "ok" : "info");
                    }}
                    aria-pressed={savedLineIds.has(line.id)}
                    aria-label={savedLineIds.has(line.id) ? "取消收藏台词" : "收藏台词"}
                    title={savedLineIds.has(line.id) ? "取消收藏这句台词" : "收藏这句台词"}
                  >
                    {savedLineIds.has(line.id) ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
                  </button>
                  <button
                    type="button"
                    className="q-icon-mini"
                    onClick={() =>
                      shareQuoteCard({
                        lineId: line.id,
                        questTitleZh: quest.titleZh,
                        questTitleEn: quest.titleEn,
                        stepTitleZh: currentStep.titleZh,
                        speakerEn: line.speakerEn,
                        speakerZh: line.speakerZh,
                        en: line.en,
                        zh: line.zh,
                      })
                    }
                    aria-label="生成台词金句卡"
                    title="生成雪笺台词金句卡"
                  >
                    <Share2 size={14} />
                  </button>
                  <button
                    className="q-mini-btn"
                    onClick={() => playLine(line, true)}
                    title="从这一句开始连续播放"
                  >
                    <PlayCircle size={14} /> 从此播放
                  </button>
                  <button
                    className={`q-play-btn ${activeNow ? "is-on" : ""}`}
                    onClick={() => {
                      if (activeNow) {
                        stopPlayback();
                      } else {
                        playLine(line, false);
                      }
                    }}
                    aria-label={activeNow ? "暂停" : "播放本句"}
                    title={line.audioUrl ? "播放角色原声" : "使用系统语音朗读"}
                  >
                    {activeNow ? <Pause size={15} /> : <Volume2 size={15} />}
                  </button>
                </div>
              </div>

              {showEn && (
                <p className="q-line-en" lang="en">
                  {renderHighlightedText(line.en, line.words, minCefr, cards, bookmarks)}
                </p>
              )}

              {showZh ? (
                line.zh && <p className="q-line-zh">{line.zh}</p>
              ) : (
                line.zh && (
                  <button
                    className="q-peek-btn"
                    onClick={() => setPeekedLines((p) => ({ ...p, [line.id]: true }))}
                  >
                    点按查看中文翻译
                  </button>
                )
              )}
            </li>
          );
        })}
      </ol>

      {/* Step / episode prev & next footer */}
      <div className="q-step-nav-foot">
        {currentStep.index > 1 ? (
          <button
            className="btn btn-ghost"
            onClick={() => switchStep(currentStep.index - 1)}
          >
            ← 上一步骤
          </button>
        ) : prevQuest ? (
          <button
            className="btn btn-ghost q-ep-nav-btn"
            onClick={() => switchQuest(prevQuest.id, { step: 1, autoPlay: isPlaying || continuous })}
            title={`上一集：${prevQuest.titleZh}`}
          >
            ← 上一集 · {prevQuest.titleZh}
          </button>
        ) : (
          <button className="btn btn-ghost" disabled>
            ← 上一步骤
          </button>
        )}
        <span className="q-step-nav-info">
          步骤 {currentStep.index} / {quest.steps.length}
        </span>
        {currentStep.index < quest.steps.length ? (
          <button
            className="btn btn-primary"
            onClick={() => switchStep(currentStep.index + 1)}
          >
            下一步骤 →
          </button>
        ) : nextQuest ? (
          <button
            className="btn btn-primary q-ep-nav-btn"
            onClick={() => switchQuest(nextQuest.id, { step: 1, autoPlay: true })}
            title={`跳转到下一集《${nextQuest.titleZh}》并自动播放`}
          >
            下一集 · {nextQuest.titleZh} →
          </button>
        ) : (
          <button className="btn btn-primary" disabled>
            已到最终章
          </button>
        )}
      </div>

      {/* Floating bottom dock (bilingual toggle + step/vocab buttons + continuous audio bar) */}
      <div className="q-dock" role="region" aria-label="精听控制栏">
        <div className="q-dock-top">
          <div className="q-mode-switch" role="group" aria-label="语言显示模式">
            {(
              [
                ["en", "EN"],
                ["zh", "中"],
                ["bilingual", "双语"],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                className={displayMode === m ? "is-on" : ""}
                onClick={() => {
                  setDisplayMode(m);
                  if (m === "en") setPeekedLines({});
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="q-dock-shortcuts">
            <button
              className={`q-dock-chip is-locate ${activeLine ? "is-ready" : ""} ${activeLineOffscreen ? "is-away" : ""}`}
              onClick={locateActiveLine}
              disabled={!activeLine}
              aria-label="追踪当前播放语音"
              title={activeLine ? "点击回到当前播放语音（单次定位）" : "播放语音后可点击追踪定位"}
            >
              <LocateFixed size={14} /> 追踪
            </button>
            <button className="q-dock-chip" onClick={() => setStepSheetOpen(true)}>
              <List size={14} /> 步骤 {currentStep.index}/{quest.steps.length}
            </button>
            <button className="q-dock-chip is-accent" onClick={() => setVocabSheetOpen(true)}>
              <BookMarked size={14} /> 词汇 {stepVocabIds.length}
            </button>
          </div>
        </div>

        <div className="q-dock-player">
          <button
            type="button"
            className={`q-dock-now ${activeLine ? "is-clickable" : ""}`}
            onClick={locateActiveLine}
            disabled={!activeLine}
            title={activeLine ? "点击定位到当前播放语音" : undefined}
          >
            <b>{activeLine ? `${activeLine.speakerZh || activeLine.speakerEn}` : currentStep.titleZh}</b>
            <small>
              {activeLine
                ? `第 ${activeLinePos}/${playableLines.length} 句${continuous ? (autoAdvance ? " · 自动连播" : " · 本节连播") : ""}`
                : `${playableLines.length} 句可播放`}
            </small>
          </button>

          <div className="q-dock-controls">
            <button
              className="icon-btn"
              onClick={() => playNeighbor(-1)}
              disabled={!playableLines.length}
              aria-label="上一句"
            >
              <SkipBack size={18} />
            </button>
            <button
              className="q-rate-btn"
              onClick={() => setRateIdx((i) => (i + 1) % RATES.length)}
              title="切换播放倍速"
            >
              {rate}x
            </button>
            <button
              className="q-dock-play"
              onClick={togglePlayPause}
              aria-label={isPlaying ? "暂停" : "播放"}
            >
              {isPlaying ? <Pause size={20} /> : <Play size={20} />}
            </button>
            <button
              className="icon-btn"
              onClick={() => playNeighbor(1)}
              disabled={!playableLines.length}
              aria-label="下一句"
            >
              <SkipForward size={18} />
            </button>
            <button
              className={`icon-btn ${repeatOne ? "is-on" : ""}`}
              onClick={() => setRepeatOne((r) => !r)}
              aria-pressed={repeatOne}
              aria-label="单句循环"
              title={repeatOne ? "已开启单句循环" : "单句循环"}
            >
              <Repeat1 size={17} />
            </button>
          </div>
        </div>
      </div>

      {/* Step selector Sheet */}
      <Sheet open={stepSheetOpen} onClose={() => setStepSheetOpen(false)} label="切换剧情步骤">
        <div className="q-sheet-body">
          <h2 className="q-sheet-title">
            {quest.titleZh} · 共 {quest.steps.length} 步
          </h2>
          <ol className="q-step-sheet-list">
            {quest.steps.map((s) => (
              <li key={s.index}>
                <button
                  className={`q-step-sheet-item ${s.index === currentStep.index ? "is-on" : ""}`}
                  onClick={() => {
                    setStepSheetOpen(false);
                    switchStep(s.index);
                  }}
                >
                  <span className="q-step-num">{String(s.index).padStart(2, "0")}</span>
                  <div className="q-step-sheet-text">
                    <b>{s.titleZh}</b>
                    <small lang="en">{s.titleEn}</small>
                  </div>
                  <span className="chip">{s.voicedCount > 0 ? `${s.voicedCount} 句配音` : `${s.lines.length} 句双语`}</span>
                </button>
              </li>
            ))}
            {nextQuest && (
              <li>
                <button
                  className="q-step-sheet-item q-step-sheet-next"
                  onClick={() => {
                    setStepSheetOpen(false);
                    switchQuest(nextQuest.id, { step: 1, autoPlay: true });
                  }}
                >
                  <span className="q-step-num">NEXT</span>
                  <div className="q-step-sheet-text">
                    <b>下一集 · {nextQuest.titleZh}</b>
                    <small lang="en">{nextQuest.titleEn}</small>
                  </div>
                  <span className="chip chip-ochre">自动连播 →</span>
                </button>
              </li>
            )}
          </ol>
        </div>
      </Sheet>

      {/* Quest Vocabulary Sheet */}
      <QuestVocabSheet
        open={vocabSheetOpen}
        onClose={() => setVocabSheetOpen(false)}
        quest={quest}
        stepTitle={currentStep.titleZh}
        stepVocab={stepVocabIds}
        atlas={atlas}
      />

      {/* Sleep Timer Sheet */}
      <Sheet open={sleepSheetOpen} onClose={() => setSleepSheetOpen(false)} label="睡眠定时关闭">
        <div className="q-sheet-body q-sleep-sheet">
          <h2 className="q-sheet-title">
            <Moon size={19} /> 睡眠定时关闭
          </h2>
          <p className="muted">
            {sleepTimer.mode === "minutes"
              ? `倒计时进行中：剩余 ${formatSleepRemaining(sleepTimer.remainingMs)}，到点自动停止播放。`
              : sleepTimer.mode === "step"
                ? "已设为播完当前步骤后自动停止，不会跳转下一节。"
                : "适合睡前磨耳朵，选择倒计时或播完本节后自动停止。"}
          </p>
          <div className="q-sleep-grid" role="group" aria-label="定时选项">
            {(
              [
                ["off", "关闭", "不自动停止"],
                ["step", "播完本节", "当前步骤结束即停"],
                [15, "15 分钟", "短时小憩"],
                [30, "30 分钟", "睡前精听"],
                [45, "45 分钟", "深度伴眠"],
                [60, "60 分钟", "长篇连播"],
              ] as [SleepTimerPreset, string, string][]
            ).map(([preset, title, desc]) => {
              const active =
                (preset === "off" && sleepTimer.mode === "off") ||
                (preset === "step" && sleepTimer.mode === "step") ||
                (typeof preset === "number" && sleepTimer.mode === "minutes" && sleepTimer.minutes === preset);
              return (
                <button
                  key={String(preset)}
                  type="button"
                  className={`q-sleep-option ${active ? "is-on" : ""}`}
                  onClick={() => {
                    setSleepTimerPreset(preset);
                    setSleepSheetOpen(false);
                    toast(
                      preset === "off"
                        ? "已关闭睡眠定时"
                        : preset === "step"
                          ? "已设为播完本节后自动停止"
                          : `已开启 ${preset} 分钟睡眠定时`,
                      "ok",
                    );
                  }}
                >
                  <b>{title}</b>
                  <small>{desc}</small>
                </button>
              );
            })}
          </div>
          <label className="q-sleep-toggle">
            <span>到点同时淡出关闭环境声</span>
            <input
              type="checkbox"
              checked={sleepTimer.stopAmbience}
              onChange={(e) => setSleepTimerStopAmbience(e.target.checked)}
            />
          </label>
        </div>
      </Sheet>

      {earLesson && <EarOpener lesson={earLesson} onClose={() => setEarLesson(null)} />}
    </div>
  );
}

/* ---------- Highlighted English Text Renderer ---------- */

function renderHighlightedText(
  text: string,
  matches: QuestWordMatch[],
  minCefr: number,
  cards: Record<string, { reps: number; s: number }>,
  bookmarks: string[],
) {
  if (!matches.length || minCefr >= 99) return text;
  const filtered = matches
    .filter((m) => m.cefr >= minCefr)
    .sort((a, b) => a.start - b.start);
  if (!filtered.length) return text;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  for (const m of filtered) {
    if (m.start < cursor || m.end > text.length) continue;
    if (m.start > cursor) {
      nodes.push(text.slice(cursor, m.start));
    }
    const card = cards[m.id];
    const mastered = card ? isMastered(card as Parameters<typeof isMastered>[0]) : false;
    const saved = bookmarks.includes(m.id);
    const cls = mastered ? "is-mastered" : saved ? "is-saved" : `lv-${m.cefr}`;
    nodes.push(
      <button
        key={`${m.start}-${m.id}`}
        type="button"
        className={`q-word ${cls}`}
        onClick={(e) => {
          e.stopPropagation();
          openWord(m.id);
        }}
        title="点击查看雪笺词卡"
      >
        {text.slice(m.start, m.end)}
      </button>,
    );
    cursor = m.end;
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes;
}

/* ---------- Quest Vocabulary Sheet + FSRS Session Launcher ---------- */

function QuestVocabSheet({
  open,
  onClose,
  quest,
  stepTitle,
  stepVocab,
  atlas,
}: {
  open: boolean;
  onClose: () => void;
  quest: QuestData;
  stepTitle: string;
  stepVocab: { id: string; count: number }[];
  atlas: ReturnType<typeof useAtlas>;
}) {
  const cards = useStore((s) => s.progress.cards);
  const bookmarks = useStore((s) => s.progress.bookmarks);
  const [scope, setScope] = useState<"step" | "all">("step");
  const [levelMin, setLevelMin] = useState<number>(2); // B1+
  const [onlyUnseen, setOnlyUnseen] = useState(false);

  const items = useMemo(() => {
    const src = scope === "step" ? stepVocab : quest.vocab;
    return src
      .map((item) => {
        const ref = atlas.byId.get(item.id);
        return ref ? { ref, count: item.count } : null;
      })
      .filter((x): x is NonNullable<typeof x> => !!x)
      .filter(({ ref }) => ref.cefr >= levelMin)
      .filter(({ ref }) => (!onlyUnseen ? true : !cards[ref.id]))
      .sort((a, b) => b.ref.cefr - a.ref.cefr || b.count - a.count);
  }, [scope, stepVocab, quest.vocab, atlas, levelMin, onlyUnseen, cards]);

  const startFsrsStudy = () => {
    const targetIds = items
      .filter(({ ref }) => !cards[ref.id] || !isMastered(cards[ref.id]))
      .slice(0, 15)
      .map(({ ref }) => ref.id);
    if (!targetIds.length) {
      toast("当前筛选下的单词都已经掌握啦！");
      return;
    }
    const { progress, settings } = store.get();
    const session = buildSession(atlas, progress, settings, { ids: targetIds });
    store.progress((p) => ({ ...p, session }));
    onClose();
    go({ page: "learn" });
  };

  return (
    <Sheet open={open} onClose={onClose} label="任务联动词汇" wide>
      <div className="q-vocab-sheet">
        <header className="q-vocab-head">
          <div>
            <p className="eyebrow">{quest.titleZh}</p>
            <h2>{scope === "step" ? `本节词汇 · ${stepTitle}` : "全任务联动词库"}</h2>
          </div>
          <button className="btn btn-primary" onClick={startFsrsStudy} disabled={!items.length}>
            <Sparkles size={16} /> 用 FSRS 学习 ({Math.min(15, items.length)} 词)
          </button>
        </header>

        <div className="q-vocab-filters">
          <div className="q-mode-switch">
            <button className={scope === "step" ? "is-on" : ""} onClick={() => setScope("step")}>
              本节 ({stepVocab.length})
            </button>
            <button className={scope === "all" ? "is-on" : ""} onClick={() => setScope("all")}>
              全任务 ({quest.vocab.length})
            </button>
          </div>

          <div className="q-filter-group">
            {[
              { label: "全部", min: 0 },
              { label: "B1+", min: 2 },
              { label: "B2+", min: 3 },
              { label: "C1+", min: 4 },
            ].map((lv) => (
              <button
                key={lv.label}
                className={`q-pill ${levelMin === lv.min ? "is-on" : ""}`}
                onClick={() => setLevelMin(lv.min)}
              >
                {lv.label}
              </button>
            ))}
            <button
              className={`q-pill ${onlyUnseen ? "is-on" : ""}`}
              onClick={() => setOnlyUnseen((v) => !v)}
            >
              仅看未学
            </button>
          </div>
        </div>

        <p className="q-vocab-count">共筛选出 {items.length} 个联动词条（点击查看完整插画与剧情原声）</p>

        <ul className="q-vocab-list">
          {items.slice(0, 200).map(({ ref, count }) => {
            const card = cards[ref.id];
            const mastered = card ? isMastered(card) : false;
            const saved = bookmarks.includes(ref.id);
            const cefrLabel = atlas.cefr[ref.cefr] ?? "";
            return (
              <li key={ref.id} className="q-vocab-row">
                <button
                  className="q-vocab-main"
                  onClick={() => {
                    onClose();
                    openWord(ref.id);
                  }}
                >
                  <div className="q-vocab-word">
                    <b lang="en">{ref.word}</b>
                    {ref.ipa && <span className="ipa">{ref.ipa}</span>}
                    <span className={`chip chip-level lv-${cefrLabel}`}>{cefrLabel}</span>
                    <span className="q-vocab-freq">出现 {count} 次</span>
                    {mastered && <span className="chip chip-status is-done">已掌握</span>}
                  </div>
                  <p className="q-vocab-zh">{ref.zh}</p>
                </button>
                <button
                  className={`icon-btn ${saved ? "is-on" : ""}`}
                  onClick={() => toggleBookmark(ref.id)}
                  aria-label={saved ? "取消收藏" : "收藏"}
                >
                  {saved ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Sheet>
  );
}
