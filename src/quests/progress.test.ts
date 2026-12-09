import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clearQuestProgress,
  formatRelativeTime,
  getQuestProgress,
  sanitizeQuestProgress,
  saveQuestProgress,
} from "./progress";

test("tracks last listened quest, per-quest progress, and preserves line on same-step revisit", () => {
  clearQuestProgress();
  saveQuestProgress({
    questId: "like-melting-snow",
    questTitleZh: "如同消融的积雪",
    step: 2,
    totalSteps: 8,
    stepTitleZh: "乘坐火车前往贝洛沃迪",
    lineId: "lms_02_004",
    speakerZh: "温斯泽",
    lineEn: "You must be Traveler and Paimon, yes?",
  });

  // Revisiting step 2 without playing a new line preserves lineId & quote preview
  saveQuestProgress(
    {
      questId: "like-melting-snow",
      questTitleZh: "如同消融的积雪",
      step: 2,
      totalSteps: 8,
      stepTitleZh: "乘坐火车前往贝洛沃迪",
    },
    { preserveLineIfSameStep: true },
  );

  const s1 = getQuestProgress();
  assert.equal(s1.last?.questId, "like-melting-snow");
  assert.equal(s1.last?.lineId, "lms_02_004");
  assert.equal(s1.last?.speakerZh, "温斯泽");

  // Switching to another quest updates last while keeping first quest's saved step
  saveQuestProgress({
    questId: "nature-and-wisdom",
    questTitleZh: "草和智慧",
    step: 4,
    totalSteps: 11,
    stepTitleZh: "净善宫",
    lineId: "naw_04_002",
    speakerZh: "提纳里",
    lineEn: "Only because we're lucky enough.",
  });

  const s2 = getQuestProgress();
  assert.equal(s2.last?.questId, "nature-and-wisdom");
  assert.equal(s2.byQuest["like-melting-snow"]?.step, 2);
  assert.equal(s2.byQuest["like-melting-snow"]?.lineId, "lms_02_004");
  assert.equal(s2.byQuest["nature-and-wisdom"]?.step, 4);
  clearQuestProgress();
});

test("sanitizes malformed quest progress and formats relative timestamps", () => {
  const clean = sanitizeQuestProgress({
    last: { questId: "ok", questTitleZh: "测试", step: 3, totalSteps: 8, stepTitleZh: "第三步", updatedAt: 1000 },
    byQuest: { bad: { questId: "", step: -1 } },
  });
  assert.equal(clean.last?.questId, "ok");
  assert.equal(clean.byQuest["ok"]?.step, 3);
  assert.equal(clean.byQuest["bad"], undefined);

  const now = 1_700_000_000_000;
  assert.equal(formatRelativeTime(now - 20_000, now), "刚刚");
  assert.equal(formatRelativeTime(now - 5 * 60_000, now), "5 分钟前");
  assert.equal(formatRelativeTime(now - 3 * 3600_000, now), "3 小时前");
  assert.equal(formatRelativeTime(now - 26 * 3600_000, now), "昨天");
});
