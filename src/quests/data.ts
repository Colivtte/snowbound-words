import type { QuestData, QuestIndex, WordOccurrencesMap } from "./types";

const base = () => `${import.meta.env.BASE_URL}quests/`;

let indexPromise: Promise<QuestIndex> | null = null;
const questPromises = new Map<string, Promise<QuestData>>();
let occPromise: Promise<WordOccurrencesMap> | null = null;

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`加载剧情数据失败 (${res.status})`);
  return (await res.json()) as T;
}

export function loadQuestIndex(): Promise<QuestIndex> {
  if (!indexPromise) indexPromise = fetchJson<QuestIndex>(`${base()}index.json`);
  return indexPromise;
}

export function loadQuest(id: string): Promise<QuestData> {
  let p = questPromises.get(id);
  if (!p) {
    p = fetchJson<QuestData>(`${base()}${encodeURIComponent(id)}.json`);
    questPromises.set(id, p);
  }
  return p;
}

export function loadWordOccurrences(): Promise<WordOccurrencesMap> {
  if (!occPromise) {
    occPromise = fetchJson<WordOccurrencesMap>(`${base()}word-occurrences.json`).catch(() => ({}));
  }
  return occPromise;
}
