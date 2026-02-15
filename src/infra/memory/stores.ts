import type { DBSchema } from 'idb';

// ── Record Types ─────────────────────────────────────────────────────

export interface SignalRecord {
  id?: number;
  type: 'dwell' | 'scroll' | 'click' | 'bounce' | 'return-visit';
  url: string;
  domain: string;
  value: number;
  timestamp: number;
}

export interface HistoryRecord {
  url: string;
  title: string;
  domain: string;
  topics: string[];
  dwellMs: number;
  scrollDepth: number;
  visitCount: number;
  lastVisit: number;
  updatedAt: number;
}

export interface PageSummaryRecord {
  url: string;
  title: string;
  domain: string;
  content: string;
  extractedAt: number;
}

export interface TemporalPatternRecord {
  id?: number;
  timeSlot: string;
  days: string[];
  topics: string[];
  confidence: number;
  detectedAt: number;
}

export interface FeedbackRecord {
  id?: number;
  type: 'positive' | 'negative';
  topics: string[];
  url: string;
  timestamp: number;
  updatedAt: number;
}

export interface EmbeddingRecord {
  version?: number;
  vector: Record<string, number>;
  createdAt: number;
  signalCount: number;
  updatedAt: number;
}

export interface TrendingContentRecord {
  url: string;
  title: string;
  domain: string;
  topics: string[];
  addedAt: number;
}

export interface TopicPreferenceRecord {
  topic: string;
  weight: number;
  embedding: number[];
  modelId: string;
  updatedAt: number;
}

// ── Database Schema ──────────────────────────────────────────────────

export interface MemoryDBSchema extends DBSchema {
  signals: {
    key: number;
    value: SignalRecord;
    indexes: {
      'by-timestamp': number;
      'by-domain': string;
      'by-domain-timestamp': [string, number];
    };
  };
  history: {
    key: string;
    value: HistoryRecord;
    indexes: {
      'by-lastVisit': number;
      'by-domain': string;
      'by-updatedAt': number;
    };
  };
  pageSummaries: {
    key: string;
    value: PageSummaryRecord;
    indexes: {
      'by-extractedAt': number;
    };
  };
  temporalPatterns: {
    key: number;
    value: TemporalPatternRecord;
    indexes: {
      'by-timeSlot': string;
      'by-detectedAt': number;
    };
  };
  feedback: {
    key: number;
    value: FeedbackRecord;
    indexes: {
      'by-timestamp': number;
      'by-updatedAt': number;
    };
  };
  embeddings: {
    key: number;
    value: EmbeddingRecord;
    indexes: {
      'by-createdAt': number;
      'by-updatedAt': number;
    };
  };
  trendingContent: {
    key: string;
    value: TrendingContentRecord;
    indexes: {
      'by-addedAt': number;
    };
  };
  topicPreferences: {
    key: string;
    value: TopicPreferenceRecord;
    indexes: {
      'by-updatedAt': number;
    };
  };
}

// ── Store Names ──────────────────────────────────────────────────────

export type StoreName =
  | 'signals'
  | 'history'
  | 'pageSummaries'
  | 'temporalPatterns'
  | 'feedback'
  | 'embeddings'
  | 'trendingContent'
  | 'topicPreferences';

export const STORE_NAMES: StoreName[] = [
  'signals',
  'history',
  'pageSummaries',
  'temporalPatterns',
  'feedback',
  'embeddings',
  'trendingContent',
  'topicPreferences',
];

export const DB_NAME = 'tiayn-memory';
export const DB_VERSION = 3;
