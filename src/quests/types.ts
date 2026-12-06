export interface QuestCharacter {
  en: string;
  zh: string;
}

export interface QuestStats {
  steps: number;
  lines: number;
  voiced: number;
  alignedZh: number;
  uniqueWords: number;
}

export interface QuestSummary {
  id: string;
  act?: string;
  titleEn: string;
  titleZh: string;
  chapterEn: string;
  chapterZh: string;
  version: string;
  category: string;
  categoryLabel: string;
  region: string;
  descriptionZh: string;
  characters: QuestCharacter[];
  stats: QuestStats;
}

export interface QuestIndex {
  version: number;
  quests: QuestSummary[];
}

export interface QuestWordMatch {
  id: string;
  surface: string;
  start: number;
  end: number;
  cefr: number;
}

export interface QuestLine {
  id: string;
  kind: "dialogue" | "choice" | "narration" | "stage";
  speakerEn: string;
  speakerZh: string;
  en: string;
  zh: string;
  audioUrl: string | null;
  words: QuestWordMatch[];
}

export interface QuestStep {
  index: number;
  titleEn: string;
  titleZh: string;
  voicedCount: number;
  lines: QuestLine[];
}

export interface QuestData extends QuestSummary {
  descriptionEn: string;
  sourceUrl: string;
  vocab: { id: string; count: number }[];
  steps: QuestStep[];
}

export interface WordOccurrence {
  questId: string;
  questTitleZh: string;
  questTitleEn: string;
  stepIndex: number;
  stepTitleZh: string;
  lineId: string;
  speakerEn: string;
  speakerZh: string;
  en: string;
  zh: string;
  audioUrl: string | null;
}

export type WordOccurrencesMap = Record<string, WordOccurrence[]>;
