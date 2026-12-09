import assert from "node:assert/strict";
import { test } from "node:test";
import type { Atlas, WordRef } from "../atlas/types";
import { buildSession, distractors, todayPlan } from "./session";
import { defaultSettings, emptyProgress } from "./store";

let n = 0;
const w = (word: string, zh: string, cefr = 2): WordRef => ({ id: `w${++n}`, word, zh, ipa: "", cefr, topic: 0, media: 0, order: n });

// Minimal atlas helper for unit testing session & distractors.
const atlasOf = (words: WordRef[]) =>
  ({ words, byId: new Map(words.map((x) => [x.id, x])), count: words.length }) as unknown as Atlas;

test("never offers a distractor that shares any meaning with the answer", () => {
  const spring = w("spring", "n. 春天；弹簧 | n. 泉水");
  const fountain = w("fountain", "n. 泉水"); // 泉水 is a *secondary* sense of spring
  const clean1 = w("summer", "n. 夏天");
  const clean2 = w("winter", "n. 冬天");
  const atlas = atlasOf([spring, fountain, clean1, clean2]);
  const options = distractors(atlas, spring, "meaning", 1);
  assert.ok(options.includes(spring.id), "the correct answer is always present");
  assert.ok(!options.includes(fountain.id), "a word meaning 泉水 must not be a distractor for spring");
});

test("never offers two distractors that share a meaning", () => {
  const spring = w("spring", "n. 春天");
  const car = w("car", "n. 小汽车；轿车");
  const automobile = w("automobile", "n. 轿车"); // shares 轿车 with car, different full gloss
  const book = w("book", "n. 书本");
  const atlas = atlasOf([spring, car, automobile, book]);
  const options = distractors(atlas, spring, "meaning", 1);
  assert.ok(!(options.includes(car.id) && options.includes(automobile.id)), "car and automobile share 轿车; only one may appear");
});

test("quest mode restricts todayPlan and buildSession to allowed quest words only", () => {
  const q1 = w("consensus", "n. 共识", 4);
  const q2 = w("unprecedented", "adj. 空前的", 4);
  const non1 = w("broccoli", "n. 西兰花", 1);
  const non2 = w("toaster", "n. 烤面包机", 1);
  const non3 = w("kettle", "n. 水壶", 1);
  const atlas = atlasOf([non1, q1, non2, q2, non3]);
  const progress = emptyProgress("word-atlas-open");
  // Add one due non-quest card and one due quest card
  progress.cards[non1.id] = { due: 1, s: 2, d: 5, el: 0, sd: 1, ls: 0, reps: 1, lapses: 0, st: 2, seen: 1 };
  progress.cards[q1.id] = { due: 1, s: 2, d: 5, el: 0, sd: 1, ls: 0, reps: 1, lapses: 0, st: 2, seen: 1 };

  const allowed = new Set([q1.id, q2.id]);
  const settings = { ...defaultSettings, dailyNew: 5, startLevel: 0, questMode: true };

  const plan = todayPlan(atlas, progress, settings, allowed);
  assert.deepEqual(plan.due, [q1.id]);
  assert.deepEqual(plan.fresh, [q2.id]);

  const sess = buildSession(atlas, progress, settings, { allowedIds: allowed });
  assert.equal(sess.questMode, true);
  assert.deepEqual(sess.reviewIds, [q1.id]);
  assert.deepEqual(sess.newIds, [q2.id]);
  assert.ok(sess.steps.every((s) => allowed.has(s.id)), "every step target must belong to quest words");
});
