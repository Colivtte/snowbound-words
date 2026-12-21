import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WordRef } from "../atlas/types";
import {
  buildEarLessonFromQuestLine,
  CURATED_EAR_LESSONS,
  detectConnectedSpeech,
  maskSentenceByChunks,
  pickTransferOccurrence,
} from "./earOpener";
import type { QuestLine, WordOccurrencesMap } from "./types";

describe("earOpener", () => {
  it("has 10 curated lessons with valid voiced tracks and matching chunks", () => {
    assert.equal(CURATED_EAR_LESSONS.length, 10);
    for (const lesson of CURATED_EAR_LESSONS) {
      assert.ok(lesson.tracks.length >= 1);
      assert.ok(lesson.tracks[0].audioUrl?.includes(".ogg"));
      assert.ok(lesson.chunks.length >= 2);
      const segs = maskSentenceByChunks(lesson.tracks[0].en, lesson.chunks);
      const matchedCount = segs.filter((s) => s.chunkIndex !== null).length;
      assert.equal(
        matchedCount,
        lesson.chunks.length,
        `Lesson ${lesson.id} chunk mismatch: matched ${matchedCount}/${lesson.chunks.length}`,
      );
    }
  });

  it("detects common connected speech patterns and builds dynamic quest lessons", () => {
    const tips = detectConnectedSpeech("I'm gonna cut it with a knife, to be honest.");
    assert.ok(tips.length >= 2);

    const byId = new Map<string, WordRef>([
      ["atmosphere", { id: "atmosphere", word: "atmosphere", zh: "氛围；大气", ipa: "", cefr: 3, topic: 0, media: 0, order: 1 }],
      ["tense", { id: "tense", word: "tense", zh: "紧张的", ipa: "", cefr: 3, topic: 0, media: 0, order: 2 }],
    ]);
    const line: QuestLine = {
      id: "l1",
      kind: "dialogue",
      speakerEn: "Chasca",
      speakerZh: "恰斯卡",
      en: "The atmosphere here is so tense, you could cut it with a knife...",
      zh: "真是剑拔弩张的氛围啊。",
      audioUrl: "https://example.com/vo.ogg",
      words: [
        { id: "atmosphere", surface: "atmosphere", start: 4, end: 14, cefr: 3 },
        { id: "tense", surface: "tense", start: 26, end: 31, cefr: 3 },
      ],
    };
    const dyn = buildEarLessonFromQuestLine(
      { id: "a-step-toward-the-future", titleZh: "迈向未来的一步" },
      { index: 7, titleZh: "与恰斯卡对话" },
      line,
      byId,
    );
    assert.equal(dyn.chunks.length, 2);
    assert.equal(dyn.transferWordId, "atmosphere");
    assert.ok(dyn.connectedSpeech.some((t) => t.phrase === "cut it"));
  });

  it("picks a different voiced transfer occurrence for Stage 5", () => {
    const occs: WordOccurrencesMap = {
      tight: [
        {
          questId: "q1",
          questTitleZh: "任务1",
          questTitleEn: "Q1",
          stepIndex: 1,
          stepTitleZh: "步骤1",
          lineId: "same_line",
          speakerEn: "Beidou",
          speakerZh: "北斗",
          en: "You seem wound a little tight.",
          zh: "你看上去有点紧张？",
          audioUrl: "https://example.com/1.ogg",
        },
        {
          questId: "q2",
          questTitleZh: "任务2",
          questTitleEn: "Q2",
          stepIndex: 2,
          stepTitleZh: "步骤2",
          lineId: "other_line",
          speakerEn: "Venti",
          speakerZh: "温迪",
          en: "Hold on tight, here we go!",
          zh: "抓紧了，出发！",
          audioUrl: "https://example.com/2.ogg",
        },
      ],
    };
    const picked = pickTransferOccurrence("tight", ["same_line"], occs);
    assert.equal(picked?.lineId, "other_line");
  });
});
