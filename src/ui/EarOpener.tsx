import {
  ArrowLeft,
  ArrowRight,
  AudioWaveform,
  BookOpen,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  Mic,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAtlas } from "../atlas/context";
import { play, stopAudio } from "../lib/audio";
import { go, openWord } from "../lib/router";
import { cue, getAudioContext } from "../lib/sound";
import {
  decodeAudioForWaveform,
  extractWaveformPeaks,
  generateFallbackPeaks,
  playBufferSlice,
  type SlicePlaybackHandle,
} from "../lib/waveform";
import { loadWordOccurrences } from "../quests/data";
import {
  markEarLessonDone,
  maskSentenceByChunks,
  pickTransferOccurrence,
  type EarLesson,
  type EarTrack,
} from "../quests/earOpener";
import type { WordOccurrence } from "../quests/types";
import { store, useStore } from "../store/store";

const STAGE_TITLES = [
  { id: 0, short: "1 盲听", label: "无字幕盲听" },
  { id: 1, short: "2 抓词", label: "抓核心词 · 清晰对照" },
  { id: 2, short: "3 拆解", label: "整句拆解 · 连读点睛" },
  { id: 3, short: "4 关字幕", label: "关掉字幕 · 倒回第一遍" },
  { id: 4, short: "5 迁移", label: "换场景迁移 · 3 秒跟读" },
] as const;

const BAR_COUNT = 56;

interface TrackAudioState {
  peaks: number[];
  buffer: AudioBuffer | null;
  duration: number;
}

export function EarOpener({
  lesson,
  onClose,
  onNextLesson,
}: {
  lesson: EarLesson;
  onClose: () => void;
  onNextLesson?: () => void;
}) {
  const atlas = useAtlas();
  const settings = useStore((s) => s.settings);

  const [stage, setStage] = useState(0);
  const [firstFeel, setFirstFeel] = useState<"blur" | "half" | "clear" | null>(null);
  const [revealedChunks, setRevealedChunks] = useState<Record<number, boolean>>({});
  const [transferOcc, setTransferOcc] = useState<WordOccurrence | null>(null);
  const [transferRevealed, setTransferRevealed] = useState(false);

  // Waveform decoded buffers & peaks per track index
  const [trackStates, setTrackStates] = useState<TrackAudioState[]>(() =>
    lesson.tracks.map((t) => ({
      peaks: generateFallbackPeaks(t.en, BAR_COUNT),
      buffer: null,
      duration: 0,
    })),
  );

  // Active playback state
  const [playingTrackIdx, setPlayingTrackIdx] = useState<number | null>(null);
  const [playProgress, setPlayProgress] = useState<Record<number, number>>({});
  const [activeRate, setActiveRate] = useState<number>(1);
  const [loopSlice, setLoopSlice] = useState(false);
  // A-B slice range [startRatio, endRatio] per track (null = full track)
  const [sliceRange, setSliceRange] = useState<Record<number, [number, number] | null>>({});

  // 3-second speaking countdown on Stage 5
  const [speakCountdown, setSpeakCountdown] = useState<number | null>(null);
  const speakTimerRef = useRef<number | null>(null);

  const sliceHandleRef = useRef<SlicePlaybackHandle | null>(null);
  const playSeqRef = useRef(0);

  const stopAll = useCallback(() => {
    playSeqRef.current++;
    if (sliceHandleRef.current) {
      sliceHandleRef.current.stop();
      sliceHandleRef.current = null;
    }
    if (speakTimerRef.current !== null) {
      window.clearInterval(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    setSpeakCountdown(null);
    stopAudio();
    setPlayingTrackIdx(null);
  }, []);

  // Reset state whenever lesson changes
  useEffect(() => {
    stopAll();
    setStage(0);
    setFirstFeel(null);
    setRevealedChunks({});
    setTransferRevealed(false);
    setPlayProgress({});
    setSliceRange({});
    setLoopSlice(false);
    setTrackStates(
      lesson.tracks.map((t) => ({
        peaks: generateFallbackPeaks(t.en, BAR_COUNT),
        buffer: null,
        duration: 0,
      })),
    );

    let live = true;
    lesson.tracks.forEach((track, idx) => {
      if (!track.audioUrl) return;
      decodeAudioForWaveform(track.audioUrl)
        .then((buf) => {
          if (!live) return;
          const peaks = extractWaveformPeaks(buf.getChannelData(0), BAR_COUNT);
          setTrackStates((prev) =>
            prev.map((item, i) => (i === idx ? { peaks, buffer: buf, duration: buf.duration } : item)),
          );
        })
        .catch(() => {
          /* keep deterministic fallback waveform; audio playback still falls back cleanly */
        });
    });

    if (lesson.transferWordId) {
      loadWordOccurrences().then((map) => {
        if (!live) return;
        const picked = pickTransferOccurrence(
          lesson.transferWordId,
          lesson.tracks.map((t) => t.lineId),
          map,
        );
        setTransferOcc(picked);
      });
    } else {
      setTransferOcc(null);
    }

    return () => {
      live = false;
      stopAll();
    };
  }, [lesson, stopAll]);

  // Lock body scroll & Esc to close
  useEffect(() => {
    document.documentElement.classList.add("is-locked");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.querySelector(".sheet-root")) return;
        e.preventDefault();
        stopAll();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.documentElement.classList.remove("is-locked");
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, stopAll]);

  // Mark lesson done once user reaches final verification / transfer stage
  useEffect(() => {
    if (stage >= 3) {
      markEarLessonDone(lesson.id);
    }
  }, [stage, lesson.id]);

  const playSingleTrack = useCallback(
    (
      idx: number,
      opts?: {
        rate?: number;
        loop?: boolean;
        full?: boolean;
        onDone?: () => void;
      },
    ) => {
      const track = lesson.tracks[idx];
      if (!track) return;
      getAudioContext();
      stopAll();
      const seq = ++playSeqRef.current;
      const rate = opts?.rate ?? 1;
      const useLoop = opts?.loop ?? false;
      const range = opts?.full ? null : sliceRange[idx] ?? null;
      const startRatio = range ? range[0] : 0;
      const endRatio = range ? range[1] : 1;

      setActiveRate(rate);
      setPlayingTrackIdx(idx);
      setPlayProgress((p) => ({ ...p, [idx]: startRatio }));

      const st = trackStates[idx];
      if (st?.buffer) {
        sliceHandleRef.current = playBufferSlice(st.buffer, {
          startRatio,
          endRatio,
          rate,
          loop: useLoop,
          onProgress: (ratio) => {
            if (seq !== playSeqRef.current) return;
            setPlayProgress((p) => ({ ...p, [idx]: ratio }));
          },
          onEnded: () => {
            if (seq !== playSeqRef.current) return;
            sliceHandleRef.current = null;
            setPlayingTrackIdx(null);
            opts?.onDone?.();
          },
        });
        return;
      }

      // Fallback when AudioBuffer is still decoding or CORS blocked
      void play(track.audioUrl, track.en, "us", rate).finally(() => {
        if (seq !== playSeqRef.current) return;
        setPlayProgress((p) => ({ ...p, [idx]: 1 }));
        setPlayingTrackIdx(null);
        opts?.onDone?.();
      });
    },
    [lesson.tracks, sliceRange, stopAll, trackStates],
  );

  const playFullDialogue = useCallback(
    (rate = 1) => {
      if (!lesson.tracks.length) return;
      if (lesson.tracks.length === 1) {
        playSingleTrack(0, { rate, full: true, loop: false });
        return;
      }
      playSingleTrack(0, {
        rate,
        full: true,
        loop: false,
        onDone: () => {
          playSingleTrack(1, { rate, full: true, loop: false });
        },
      });
    },
    [lesson.tracks.length, playSingleTrack],
  );

  const playClearChunk = useCallback(
    (chunkIdx: number) => {
      const ch = lesson.chunks[chunkIdx];
      if (!ch) return;
      stopAll();
      if (store.get().settings.sfx) void cue("flip");
      const ref = ch.wordId ? atlas.byId.get(ch.wordId) : undefined;
      const url = ref ? atlas.audio(ref, settings.accent) : null;
      void play(url, ch.text, settings.accent, url ? 1 : 0.9);
    },
    [atlas, lesson.chunks, settings.accent, stopAll],
  );

  const startShadowingCountdown = useCallback(() => {
    playSingleTrack(0, {
      rate: 1,
      full: true,
      loop: false,
      onDone: () => {
        if (store.get().settings.sfx) void cue("tap");
        let left = 3;
        setSpeakCountdown(left);
        speakTimerRef.current = window.setInterval(() => {
          left--;
          if (left <= 0) {
            if (speakTimerRef.current !== null) {
              window.clearInterval(speakTimerRef.current);
              speakTimerRef.current = null;
            }
            setSpeakCountdown(0);
            if (store.get().settings.sfx) void cue("correct");
          } else {
            setSpeakCountdown(left);
          }
        }, 1000);
      },
    });
  }, [playSingleTrack]);

  const maskedSegments = useMemo(
    () => maskSentenceByChunks(lesson.tracks[0]?.en ?? "", lesson.chunks),
    [lesson.tracks, lesson.chunks],
  );

  const allChunksRevealed =
    lesson.chunks.length > 0 && lesson.chunks.every((_, i) => !!revealedChunks[i]);

  const goStage = (nextStage: number) => {
    stopAll();
    setStage(Math.max(0, Math.min(STAGE_TITLES.length - 1, nextStage)));
  };

  const primaryTrack = lesson.tracks[0];
  const secondaryTrack = lesson.tracks[1];

  const overlay = (
    <div className="ear-overlay" role="dialog" aria-modal="true" aria-label={`开耳精听：${lesson.titleZh}`}>
      <div className="ear-shell">
        {/* Top HUD matching retro cassette listening studio */}
        <header className="ear-hud">
          <div className="ear-brand">
            <span className="ear-brand-bars" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            <span className="ear-breadcrumb">
              雪笺开耳计划{lesson.epNum ? ` / ${lesson.epNum}` : ""} · {STAGE_TITLES[stage].label}
            </span>
          </div>
          <button
            type="button"
            className="icon-btn ear-close-btn"
            onClick={() => {
              stopAll();
              onClose();
            }}
            aria-label="关闭开耳精听"
          >
            <X size={20} />
          </button>
        </header>

        {/* 5-stage progress rail */}
        <nav className="ear-steps" aria-label="开耳精听阶段">
          {STAGE_TITLES.map((st) => (
            <button
              key={st.id}
              type="button"
              className={`ear-step-pill ${stage === st.id ? "is-on" : ""} ${stage > st.id ? "is-done" : ""}`}
              onClick={() => goStage(st.id)}
            >
              {stage > st.id && <Check size={12} />}
              {st.short}
            </button>
          ))}
        </nav>

        {/* Main stage body */}
        <div className="ear-body">
          {/* STAGE 1: Blind First Listen */}
          {stage === 0 && (
            <div className="ear-panel is-blind">
              <div className="ear-cassette-head">
                <div className="ear-cassette-copy">
                  <span className="ear-ep-tag">
                    {lesson.epNum ? `EP ${lesson.epNum} · 90 SEC` : lesson.questTitleZh}
                  </span>
                  <h2 className="ear-title">{lesson.titleZh}</h2>
                  <p className="ear-hook">{lesson.hookZh}</p>
                </div>
                <div className="ear-cassette-badge" aria-hidden="true">
                  <div className="ear-tape-top">
                    <span>A</span>
                    <b>SNOWBOUND</b>
                    <span>{lesson.epNum || "VO"}</span>
                  </div>
                  <div className="ear-tape-reels">
                    <span className={`ear-reel ${playingTrackIdx !== null ? "is-spin" : ""}`} />
                    <span className="ear-tape-window" />
                    <span className={`ear-reel ${playingTrackIdx !== null ? "is-spin" : ""}`} />
                  </div>
                  <div className="ear-tape-foot">1.0× ORIGINAL · BLIND LISTEN</div>
                </div>
              </div>

              <div className="ear-tracks-stack">
                {lesson.tracks.map((tr, idx) => (
                  <WaveformTrackView
                    key={tr.lineId}
                    track={tr}
                    state={trackStates[idx]}
                    tone={idx === 0 ? "sky" : "coral"}
                    isPlaying={playingTrackIdx === idx}
                    progress={playProgress[idx] ?? 0}
                    slice={null}
                    selectable={false}
                    onPlayToggle={() =>
                      playingTrackIdx === idx ? stopAll() : playSingleTrack(idx, { rate: 1, full: true })
                    }
                    onSliceChange={() => {}}
                  />
                ))}
              </div>

              <div className="ear-play-bar">
                <button
                  type="button"
                  className="btn btn-primary btn-xl ear-main-play"
                  onClick={() => (playingTrackIdx !== null ? stopAll() : playFullDialogue(1))}
                >
                  {playingTrackIdx !== null ? (
                    <>
                      <Pause size={19} /> 暂停原声
                    </>
                  ) : (
                    <>
                      <Play size={19} /> 无字幕盲听 1.0×
                    </>
                  )}
                </button>
              </div>

              <div className="ear-feel-box">
                <p>第一遍听感如何？</p>
                <div className="ear-feel-btns">
                  {(
                    [
                      ["blur", "糊成一团"],
                      ["half", "听清一半"],
                      ["clear", "基本听懂"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`ear-feel-btn ${firstFeel === key ? "is-on" : ""}`}
                      onClick={() => {
                        setFirstFeel(key);
                        if (store.get().settings.sfx) void cue("tap");
                        goStage(1);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STAGE 2: Keyword & Chunk Anchoring + Clear vs Original Slice */}
          {stage === 1 && primaryTrack && (
            <div className="ear-panel">
              <div className="ear-stage-cue">
                <span className="ear-cue-badge is-gold">先抓核心词</span>
                <p>点击下方空缺词块即可听 <b>清晰示范</b>，再对比下方 <b>原声 1.0× / 慢速 0.75×</b>；可在波形上直接拖选任意半秒切片循环精听。</p>
              </div>

              <div className="ear-masked-card">
                <p className="ear-masked-en" lang="en">
                  {maskedSegments.map((seg, idx) => {
                    if (seg.chunkIndex === null) return <span key={idx}>{seg.text}</span>;
                    const cIdx = seg.chunkIndex;
                    const ch = lesson.chunks[cIdx];
                    const open = !!revealedChunks[cIdx];
                    return (
                      <button
                        key={idx}
                        type="button"
                        className={`ear-blank-chip tone-${ch.tone} ${open ? "is-open" : ""}`}
                        onClick={() => {
                          setRevealedChunks((prev) => ({ ...prev, [cIdx]: true }));
                          playClearChunk(cIdx);
                        }}
                        title={open ? "再听清晰示范" : "点击揭晓并听清晰示范"}
                      >
                        {open ? seg.text : "·".repeat(Math.min(10, Math.max(4, seg.text.length)))}
                      </button>
                    );
                  })}
                </p>

                {lesson.chunks.length > 0 && (
                  <div className="ear-chunk-grid">
                    {lesson.chunks.map((ch, cIdx) => {
                      const open = !!revealedChunks[cIdx];
                      return (
                        <button
                          key={ch.text}
                          type="button"
                          className={`ear-chunk-card tone-${ch.tone} ${open ? "is-open" : ""}`}
                          onClick={() => {
                            setRevealedChunks((prev) => ({ ...prev, [cIdx]: true }));
                            playClearChunk(cIdx);
                          }}
                        >
                          <div className="ear-chunk-head">
                            <b lang="en">{open ? ch.text : `关键词 ${cIdx + 1}`}</b>
                            <span className="ear-demo-tag">
                              <Volume2 size={12} /> 清晰示范
                            </span>
                          </div>
                          <small>{open ? ch.gloss : "点按揭晓并听清晰发音"}</small>
                        </button>
                      );
                    })}
                  </div>
                )}

                {lesson.chunks.length > 0 && !allChunksRevealed && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm ear-reveal-all"
                    onClick={() => {
                      const next: Record<number, boolean> = {};
                      lesson.chunks.forEach((_, i) => (next[i] = true));
                      setRevealedChunks(next);
                    }}
                  >
                    <Eye size={14} /> 全部揭晓
                  </button>
                )}
              </div>

              <WaveformTrackView
                track={primaryTrack}
                state={trackStates[0]}
                tone="sky"
                isPlaying={playingTrackIdx === 0}
                progress={playProgress[0] ?? 0}
                slice={sliceRange[0] ?? null}
                selectable
                onPlayToggle={() =>
                  playingTrackIdx === 0
                    ? stopAll()
                    : playSingleTrack(0, { rate: activeRate, loop: loopSlice })
                }
                onSliceChange={(rng) => setSliceRange((prev) => ({ ...prev, 0: rng }))}
              />

              <div className="ear-compare-controls">
                <button
                  type="button"
                  className={`ear-mode-btn is-original ${playingTrackIdx === 0 && activeRate === 1 ? "is-active" : ""}`}
                  onClick={() => playSingleTrack(0, { rate: 1, loop: loopSlice })}
                >
                  <Play size={14} /> {sliceRange[0] ? "原声切片 1.0×" : "原声 1.0×"}
                </button>
                <button
                  type="button"
                  className={`ear-mode-btn is-slow ${playingTrackIdx === 0 && activeRate < 1 ? "is-active" : ""}`}
                  onClick={() => playSingleTrack(0, { rate: 0.75, loop: loopSlice })}
                >
                  <Volume2 size={14} /> 清晰慢速 0.75×
                </button>
                <button
                  type="button"
                  className={`ear-mode-btn ${loopSlice ? "is-loop-on" : ""}`}
                  onClick={() => setLoopSlice((v) => !v)}
                  aria-pressed={loopSlice}
                >
                  <Repeat size={14} /> {loopSlice ? "循环中" : "循环复读"}
                </button>
                {sliceRange[0] && (
                  <button
                    type="button"
                    className="ear-mode-btn"
                    onClick={() => setSliceRange((prev) => ({ ...prev, 0: null }))}
                  >
                    <RotateCcw size={13} /> 重置整句
                  </button>
                )}
              </div>
            </div>
          )}

          {/* STAGE 3: Full Breakdown, Connected Speech & Grammar Note */}
          {stage === 2 && (
            <div className="ear-panel">
              <div className="ear-stage-cue">
                <span className="ear-cue-badge is-coral">整句拆解</span>
                <p>对照连读规律与语用点睛，点任意色块词可查词条详情或复听原声。</p>
              </div>

              <div className="ear-breakdown-list">
                {lesson.tracks.map((tr, idx) => (
                  <div key={tr.lineId} className={`ear-breakdown-card tone-${idx === 0 ? "sky" : "coral"}`}>
                    <div className="ear-breakdown-top">
                      <span className="ear-speaker-pill">
                        {tr.speakerZh || tr.speakerEn}
                        {tr.speakerZh && tr.speakerZh !== tr.speakerEn ? ` · ${tr.speakerEn}` : ""}
                      </span>
                      <div className="ear-breakdown-btns">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => playSingleTrack(idx, { rate: 1, full: true })}
                        >
                          <Volume2 size={14} /> 原声
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => playSingleTrack(idx, { rate: 0.75, full: true })}
                        >
                          0.75×
                        </button>
                      </div>
                    </div>
                    <p className="ear-breakdown-en" lang="en">
                      {idx === 0
                        ? maskedSegments.map((seg, sIdx) => {
                            if (seg.chunkIndex === null) return <span key={sIdx}>{seg.text}</span>;
                            const ch = lesson.chunks[seg.chunkIndex];
                            return ch.wordId ? (
                              <button
                                key={sIdx}
                                type="button"
                                className={`ear-inline-chunk tone-${ch.tone}`}
                                onClick={() => openWord(ch.wordId!)}
                                title={`查看 ${ch.text} 词条详情`}
                              >
                                {seg.text}
                              </button>
                            ) : (
                              <mark key={sIdx} className={`ear-inline-chunk tone-${ch.tone}`}>
                                {seg.text}
                              </mark>
                            );
                          })
                        : tr.en}
                    </p>
                    <p className="ear-breakdown-zh">{tr.zh}</p>
                  </div>
                ))}
              </div>

              <div className="ear-insight-card">
                <div className="ear-insight-title">
                  <Sparkles size={15} /> 地道表达 & 语用点睛
                </div>
                <p>{lesson.grammarNoteZh}</p>
              </div>

              {lesson.connectedSpeech.length > 0 && (
                <div className="ear-links-card">
                  <div className="ear-insight-title">
                    <AudioWaveform size={15} /> 听清连读 / 弱读
                  </div>
                  <ul className="ear-links-list">
                    {lesson.connectedSpeech.map((tip) => (
                      <li key={tip.phrase}>
                        <code lang="en">{tip.phrase}</code>
                        <span>{tip.note}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="ear-context-row">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    stopAll();
                    onClose();
                    go({
                      page: "quests",
                      id: lesson.questId,
                      step: lesson.stepIndex,
                      line: lesson.tracks[0]?.lineId,
                    });
                  }}
                >
                  <ExternalLink size={14} /> 跳回原剧情《{lesson.questTitleZh}》
                </button>
              </div>
            </div>
          )}

          {/* STAGE 4: Subtitle-Free Verification ("关掉字幕，倒回第一遍") */}
          {stage === 3 && (
            <div className="ear-panel is-verify">
              <div className="ear-verify-head">
                <span className="ear-cue-badge is-mint">关掉字幕 · 二次验证</span>
                <h3>回到第一秒，听感变了吗？</h3>
                <p>彻底关掉所有中英文字幕，只听同一段 1.0× 原声，感受大脑自动拼出完整词句的瞬间。</p>
              </div>

              <div className="ear-tracks-stack">
                {lesson.tracks.map((tr, idx) => (
                  <WaveformTrackView
                    key={tr.lineId}
                    track={tr}
                    state={trackStates[idx]}
                    tone={idx === 0 ? "sky" : "coral"}
                    isPlaying={playingTrackIdx === idx}
                    progress={playProgress[idx] ?? 0}
                    slice={null}
                    selectable={false}
                    onPlayToggle={() =>
                      playingTrackIdx === idx ? stopAll() : playSingleTrack(idx, { rate: 1, full: true })
                    }
                    onSliceChange={() => {}}
                  />
                ))}
              </div>

              <div className="ear-play-bar">
                <button
                  type="button"
                  className="btn btn-primary btn-xl ear-main-play"
                  onClick={() => (playingTrackIdx !== null ? stopAll() : playFullDialogue(1))}
                >
                  {playingTrackIdx !== null ? (
                    <>
                      <Pause size={19} /> 暂停
                    </>
                  ) : (
                    <>
                      <Play size={19} /> 同一段录音 1.0×
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* STAGE 5: Transfer Listening + 3-Second Speaking Prompt */}
          {stage === 4 && (
            <div className="ear-panel">
              {transferOcc && (
                <div className="ear-transfer-card">
                  <div className="ear-stage-cue">
                    <span className="ear-cue-badge is-mint">换个场景再听</span>
                    <p>
                      换一段含核心词 <b lang="en">{lesson.transferKeyword || lesson.transferWordId}</b> 的《原神》原声，不看字幕能听出来吗？
                    </p>
                  </div>
                  <div className="ear-transfer-meta">
                    <span className="ex-tag is-quest">
                      {transferOcc.questTitleZh} · {transferOcc.speakerEn}
                      {transferOcc.speakerZh && transferOcc.speakerZh !== transferOcc.speakerEn
                        ? ` (${transferOcc.speakerZh})`
                        : ""}
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        stopAll();
                        void play(transferOcc.audioUrl, transferOcc.en, "us", 1);
                      }}
                    >
                      <Play size={14} /> 听迁移原声 1.0×
                    </button>
                  </div>

                  {transferRevealed ? (
                    <div className="ear-transfer-reveal">
                      <p className="ear-breakdown-en" lang="en">
                        {transferOcc.en}
                      </p>
                      <p className="ear-breakdown-zh">{transferOcc.zh}</p>
                      {lesson.transferWordId && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => openWord(lesson.transferWordId!)}
                        >
                          <BookOpen size={14} /> 查看词条
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setTransferRevealed(true)}
                    >
                      <Eye size={14} /> 听完了，揭晓迁移原句
                    </button>
                  )}
                </div>
              )}

              <div className="ear-shadow-card">
                <div className="ear-stage-cue">
                  <span className="ear-cue-badge is-coral">轮到你开口</span>
                  <p>
                    {secondaryTrack
                      ? `听完 ${primaryTrack?.speakerZh || primaryTrack?.speakerEn} 的话，给你 3 秒脱口跟读或接住对话！`
                      : "听完原声后立刻给你 3 秒倒计时，大声模仿重音与连读！"}
                  </p>
                </div>

                <div className="ear-shadow-action">
                  <button
                    type="button"
                    className="btn btn-primary ear-shadow-btn"
                    onClick={startShadowingCountdown}
                  >
                    <Mic size={17} /> 听原声 → 3 秒跟读
                  </button>
                  {speakCountdown !== null && (
                    <div className={`ear-countdown ${speakCountdown === 0 ? "is-done" : ""}`}>
                      {speakCountdown > 0 ? (
                        <>
                          <b>{speakCountdown}</b>
                          <span>轮到你开口复述…</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={20} />
                          <span>完成！这句已经刻进耳朵里了</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer step navigation */}
        <footer className="ear-foot">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => goStage(stage - 1)}
            disabled={stage === 0}
          >
            <ArrowLeft size={16} /> 上一步
          </button>

          {stage < STAGE_TITLES.length - 1 ? (
            <button type="button" className="btn btn-primary" onClick={() => goStage(stage + 1)}>
              {STAGE_TITLES[stage + 1].short.replace(/^\d+\s*/, "下一步：")} <ArrowRight size={16} />
            </button>
          ) : onNextLesson ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                stopAll();
                onNextLesson();
              }}
            >
              下一期开耳微课 <ArrowRight size={16} />
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                stopAll();
                onClose();
              }}
            >
              <CheckCircle2 size={16} /> 完成开耳精听
            </button>
          )}
        </footer>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(overlay, document.body) : overlay;
}

/* ---------- Interactive Real Waveform Bar Track ---------- */

function WaveformTrackView({
  track,
  state,
  tone,
  isPlaying,
  progress,
  slice,
  selectable,
  onPlayToggle,
  onSliceChange,
}: {
  track: EarTrack;
  state: TrackAudioState;
  tone: "sky" | "coral";
  isPlaying: boolean;
  progress: number;
  slice: [number, number] | null;
  selectable: boolean;
  onPlayToggle: () => void;
  onSliceChange: (range: [number, number] | null) => void;
}) {
  const barWrapRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<number | null>(null);
  const [draftRange, setDraftRange] = useState<[number, number] | null>(null);

  const ratioFromClientX = (clientX: number) => {
    const el = barWrapRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width)));
  };

  const activeRange = draftRange ?? slice;
  const dur = state?.duration ?? 0;

  return (
    <div className={`ear-wave-row tone-${tone} ${isPlaying ? "is-playing" : ""}`}>
      <button
        type="button"
        className="ear-wave-play"
        onClick={onPlayToggle}
        aria-label={isPlaying ? "暂停" : `播放 ${track.speakerZh || track.speakerEn}`}
      >
        {isPlaying ? <Pause size={16} /> : <Play size={16} />}
      </button>

      <div className="ear-wave-main">
        <div className="ear-wave-meta">
          <span className={`ear-wave-spk tone-${tone}`}>
            {track.speakerZh || track.speakerEn}
          </span>
          <small className="ear-wave-time">
            {activeRange && dur > 0
              ? `切片 ${(activeRange[0] * dur).toFixed(1)}s – ${(activeRange[1] * dur).toFixed(1)}s`
              : dur > 0
                ? `${dur.toFixed(1)}s`
                : "原声波形"}
          </small>
        </div>

        <div
          ref={barWrapRef}
          className={`ear-wave-bars ${selectable ? "is-selectable" : ""}`}
          onPointerDown={(e) => {
            if (!selectable) {
              onPlayToggle();
              return;
            }
            const r = ratioFromClientX(e.clientX);
            dragStartRef.current = r;
            setDraftRange([r, r]);
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!selectable || dragStartRef.current === null) return;
            const cur = ratioFromClientX(e.clientX);
            const a = Math.min(dragStartRef.current, cur);
            const b = Math.max(dragStartRef.current, cur);
            setDraftRange([a, b]);
          }}
          onPointerUp={() => {
            if (!selectable || dragStartRef.current === null) return;
            const r = draftRange;
            dragStartRef.current = null;
            setDraftRange(null);
            if (r && r[1] - r[0] >= 0.06) {
              onSliceChange([Number(r[0].toFixed(3)), Number(r[1].toFixed(3))]);
            }
          }}
          title={selectable ? "按住拖动可截取局部半秒切片循环精听" : "点击播放原声"}
        >
          {activeRange && (
            <span
              className="ear-wave-slice-box"
              style={{
                left: `${activeRange[0] * 100}%`,
                width: `${Math.max(2, (activeRange[1] - activeRange[0]) * 100)}%`,
              }}
            />
          )}
          {(state?.peaks ?? []).map((amp, i) => {
            const barPos = (i + 0.5) / BAR_COUNT;
            const played = isPlaying ? barPos <= progress : progress > 0 && barPos <= progress;
            const inSlice = activeRange ? barPos >= activeRange[0] && barPos <= activeRange[1] : true;
            return (
              <span
                key={i}
                className={`ear-bar ${played ? "is-played" : ""} ${inSlice ? "" : "is-muted"}`}
                style={{ height: `${Math.round(amp * 100)}%` }}
              />
            );
          })}
          {(isPlaying || progress > 0) && (
            <span className="ear-playhead" style={{ left: `${Math.min(100, progress * 100)}%` }} />
          )}
        </div>
      </div>
    </div>
  );
}
