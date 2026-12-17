import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clearSavedQuestLines,
  getSavedQuestLines,
  isQuestLineSaved,
  removeSavedQuestLine,
  restoreSavedQuestLines,
  sanitizeSavedQuestLines,
  toggleSavedQuestLine,
} from "./savedLines";

describe("savedLines", () => {
  it("toggles, deduplicates, and removes saved quest dialogue lines", () => {
    clearSavedQuestLines();
    const sample = {
      lineId: "faw_01_001",
      questId: "fire-and-war",
      questTitleZh: "火与战争",
      questTitleEn: "Fire and War",
      stepIndex: 1,
      stepTitleZh: "序幕",
      speakerEn: "Venti",
      speakerZh: "温迪",
      en: "The wind carries old memories across Mondstadt.",
      zh: "风将古老的记忆吹过蒙德。",
      audioUrl: "https://example.com/vo.ogg",
    };

    assert.equal(toggleSavedQuestLine(sample), true);
    assert.equal(isQuestLineSaved("faw_01_001"), true);
    assert.equal(getSavedQuestLines().length, 1);

    assert.equal(toggleSavedQuestLine(sample), false);
    assert.equal(isQuestLineSaved("faw_01_001"), false);
    assert.equal(getSavedQuestLines().length, 0);

    toggleSavedQuestLine(sample);
    removeSavedQuestLine("faw_01_001");
    assert.equal(getSavedQuestLines().length, 0);
  });

  it("sanitizes malformed entries and restores backup arrays cleanly", () => {
    const cleaned = sanitizeSavedQuestLines([
      null,
      { lineId: "", questId: "q1", en: "missing id" },
      {
        lineId: "l1",
        questId: "q1",
        questTitleZh: "任务一",
        questTitleEn: "Quest 1",
        stepIndex: 2,
        stepTitleZh: "第二步",
        speakerEn: "Zhongli",
        speakerZh: "钟离",
        en: "The currencies that flow through this land are my flesh and blood.",
        zh: "大陆所流通的一切银钱皆是我的血肉。",
        audioUrl: "https://example.com/z.ogg",
        savedAt: 1000,
      },
      {
        lineId: "l1", // duplicate lineId should be dropped
        questId: "q1",
        en: "Duplicate",
        savedAt: 2000,
      },
    ]);
    assert.equal(cleaned.length, 1);
    assert.equal(cleaned[0].lineId, "l1");
    restoreSavedQuestLines(cleaned);
    assert.equal(getSavedQuestLines().length, 1);
    clearSavedQuestLines();
  });
});
