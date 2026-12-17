import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WordRef } from "../atlas/types";
import { buildClozeRound, checkClozeAnswer, createClozeQuestion } from "./cloze";
import type { WordOccurrence, WordOccurrencesMap } from "./types";

const makeOcc = (overrides: Partial<WordOccurrence>): WordOccurrence => ({
  questId: "wind-and-freedom",
  questTitleZh: "风和自由",
  questTitleEn: "Wind and Freedom",
  stepIndex: 1,
  stepTitleZh: "序幕",
  lineId: "line_1",
  speakerEn: "Venti",
  speakerZh: "温迪",
  en: "That's why part of your plan involved implementing the rules.",
  zh: "所以才会涉及履行规则。",
  audioUrl: "https://example.com/vo.ogg",
  ...overrides,
});

describe("quest cloze", () => {
  it("extracts inflected surface form and detects exact vs base-form answers", () => {
    const q = createClozeQuestion("implement", "implement", "实施；执行", makeOcc({}));
    assert.ok(q);
    assert.equal(q.answer, "implementing");
    assert.equal(checkClozeAnswer("implementing", q.answer, q.headword), "exact");
    assert.equal(checkClozeAnswer("IMPLEMENTING", q.answer, q.headword), "exact");
    assert.equal(checkClozeAnswer("implement", q.answer, q.headword), "base-form");
    assert.equal(checkClozeAnswer("completely", q.answer, q.headword), "wrong");
  });

  it("prioritizes voiced occurrences and avoids reusing the same dialogue line", () => {
    const byId = new Map<string, WordRef>([
      ["implement", { id: "implement", word: "implement", zh: "实施", ipa: "/ˈɪmplɪment/", cefr: 3, topic: 0, media: 0, order: 1 }],
      ["currency", { id: "currency", word: "currency", zh: "货币", ipa: "/ˈkʌrənsi/", cefr: 2, topic: 0, media: 0, order: 2 }],
    ]);
    const occMap: WordOccurrencesMap = {
      implement: [
        makeOcc({ lineId: "silent_line", audioUrl: null }),
        makeOcc({ lineId: "voiced_line", audioUrl: "https://example.com/voiced.ogg" }),
      ],
      currency: [
        makeOcc({
          lineId: "voiced_line", // same lineId as above, should be skipped if already used
          en: "The currencies flow through this land.",
          zh: "银钱流过大地。",
        }),
        makeOcc({
          lineId: "zhongli_line",
          speakerEn: "Zhongli",
          speakerZh: "钟离",
          en: "The currencies that flow through this land are my flesh and blood.",
          zh: "大陆所流通的一切银钱皆是我的血肉。",
          audioUrl: "https://example.com/zhongli.ogg",
        }),
      ],
    };

    // Single word always prefers voiced over silent
    const single = buildClozeRound(["implement"], occMap, byId, 10, 42);
    assert.equal(single.length, 1);
    assert.equal(single[0].occ.lineId, "voiced_line");

    // Two words sharing a candidate lineId never reuse the same dialogue line
    const round = buildClozeRound(["implement", "currency"], occMap, byId, 10, 42);
    assert.equal(round.length, 2);
    assert.notEqual(round[0].occ.lineId, round[1].occ.lineId);
    const currQ = round.find((x) => x.wordId === "currency");
    assert.equal(currQ?.answer, "currencies");
  });
});
