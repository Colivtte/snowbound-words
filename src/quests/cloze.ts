import type { WordRef } from "../atlas/types";
import { normalize, shuffle, splitHighlight } from "../lib/text";
import type { WordOccurrence, WordOccurrencesMap } from "./types";

export interface ClozeQuestion {
  wordId: string;
  headword: string;
  zhMeaning: string;
  before: string;
  answer: string;
  after: string;
  occ: WordOccurrence;
}

export type ClozeCheckResult = "exact" | "base-form" | "wrong";

const WORD_TOKEN_RE = /^[A-Za-z]+(?:['’\-][A-Za-z]+)*$/;

export function createClozeQuestion(
  wordId: string,
  headword: string,
  zhMeaning: string,
  occ: WordOccurrence,
): ClozeQuestion | null {
  if (!occ.en.trim() || !occ.zh.trim()) return null;
  const parts = splitHighlight(occ.en, headword);
  if (!parts) return null;
  const [before, answer, after] = parts;
  if (!WORD_TOKEN_RE.test(answer)) return null;
  if (!/[A-Za-z]/.test(`${before}${after}`)) return null;
  return {
    wordId,
    headword,
    zhMeaning,
    before,
    answer,
    after,
    occ,
  };
}

function scoreOccurrence(occ: WordOccurrence): number {
  let score = 0;
  if (occ.audioUrl) score += 100;
  const len = occ.en.length;
  if (len >= 35 && len <= 170) score += 30;
  else if (len < 35) score += 10;
  else if (len <= 240) score += 15;
  return score;
}

export function buildClozeRound(
  candidateWordIds: string[],
  occurrences: WordOccurrencesMap,
  byId: Map<string, WordRef>,
  count = 10,
  seed?: number,
): ClozeQuestion[] {
  const orderedIds = seed === undefined ? shuffle(candidateWordIds) : shuffle(candidateWordIds, seed);
  const usedLines = new Set<string>();
  const out: ClozeQuestion[] = [];

  for (const wordId of orderedIds) {
    if (out.length >= count) break;
    const ref = byId.get(wordId);
    const list = occurrences[wordId];
    if (!ref || !list?.length) continue;

    // Sort candidate occurrences: voiced & ideal length first
    const ranked = [...list].sort((a, b) => scoreOccurrence(b) - scoreOccurrence(a));
    for (const occ of ranked) {
      if (usedLines.has(occ.lineId)) continue;
      const q = createClozeQuestion(wordId, ref.word, ref.zh, occ);
      if (q) {
        usedLines.add(occ.lineId);
        out.push(q);
        break;
      }
    }
  }
  return out;
}

export function checkClozeAnswer(input: string, answer: string, headword: string): ClozeCheckResult {
  const cleanInput = normalize(input);
  const cleanAnswer = normalize(answer);
  if (!cleanInput) return "wrong";
  if (cleanInput === cleanAnswer) return "exact";
  const cleanHead = normalize(headword);
  if (cleanHead && cleanHead !== cleanAnswer && cleanInput === cleanHead) {
    return "base-form";
  }
  return "wrong";
}
