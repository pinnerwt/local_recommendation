import type { FeedItem } from './feed-loader.ts';
import { clusterByEmbedding } from '../../infra/vector-store/embedding-cluster.ts';

export interface AssemblyDeps {
  embedTexts: (texts: string[]) => Promise<number[][]>;
}

export interface AssemblyOptions {
  maxPerSourceType?: number;
  minDomainsInFirst10?: number;
  exploratoryRatio?: number;
  pageSize?: number;
}

const DEFAULT_MAX_SOURCE_RATIO = 0.4;
const DEFAULT_MIN_DOMAINS_FIRST_TEN = 3;
const DEFAULT_EXPLORATORY_RATIO = 0.3;
const DEFAULT_PAGE_SIZE = 20;
const EXPLORATORY_SIMILARITY_THRESHOLD = 0.7;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

async function classifyExploratory(
  items: FeedItem[],
  deps: AssemblyDeps,
): Promise<Set<string>> {
  const allTopics: string[] = [];
  const topicToItems = new Map<string, string[]>();

  for (const item of items) {
    for (const topic of item.topics) {
      if (!topicToItems.has(topic)) {
        allTopics.push(topic);
        topicToItems.set(topic, []);
      }
      topicToItems.get(topic)!.push(item.url);
    }
  }

  if (allTopics.length === 0) return new Set();

  const embeddings = await deps.embedTexts(allTopics);
  const clusters = clusterByEmbedding(allTopics, embeddings, EXPLORATORY_SIMILARITY_THRESHOLD);

  const exploratoryUrls = new Set<string>();
  for (const cluster of clusters) {
    if (cluster.members.length <= 1) {
      for (const topic of cluster.members) {
        const urls = topicToItems.get(topic) ?? [];
        for (const url of urls) {
          exploratoryUrls.add(url);
        }
      }
    }
  }

  return exploratoryUrls;
}

function enforceSourceRatio(items: FeedItem[], maxRatio: number): FeedItem[] {
  const working = [...items];

  while (working.length > 0) {
    const allowedPerType = Math.max(1, Math.floor(working.length * maxRatio));
    const counts = new Map<FeedItem['sourceType'], number>();

    for (const item of working) {
      counts.set(item.sourceType, (counts.get(item.sourceType) ?? 0) + 1);
    }

    const overflowing = [...counts.entries()]
      .filter(([, count]) => count > allowedPerType)
      .sort((a, b) => b[1] - a[1])[0];

    if (!overflowing) {
      break;
    }

    const [sourceType] = overflowing;
    const indexToRemove = working
      .map((item, index) => ({ item, index }))
      .reverse()
      .find((entry) => entry.item.sourceType === sourceType)?.index;

    if (indexToRemove === undefined) {
      break;
    }

    working.splice(indexToRemove, 1);
  }

  return working;
}

function enforceDomainDiversity(items: FeedItem[], minDomainsInFirst10: number): FeedItem[] {
  const result = [...items];
  const firstWindow = Math.min(10, result.length);
  const seen = new Set(result.slice(0, firstWindow).map((item) => item.domain));

  if (seen.size >= minDomainsInFirst10) {
    return result;
  }

  const picked: FeedItem[] = [];
  const pickedDomains = new Set<string>();
  for (const item of result) {
    if (pickedDomains.has(item.domain)) {
      continue;
    }
    picked.push(item);
    pickedDomains.add(item.domain);
    if (pickedDomains.size >= minDomainsInFirst10) {
      break;
    }
  }

  if (pickedDomains.size < minDomainsInFirst10) {
    return result;
  }

  const pickedUrls = new Set(picked.map((item) => item.url));
  const remaining = result.filter((item) => !pickedUrls.has(item.url));

  return [...picked, ...remaining];
}

export async function assembleFeed(
  items: FeedItem[],
  deps: AssemblyDeps,
  options: AssemblyOptions = {},
): Promise<FeedItem[]> {
  const maxSourceRatio = clamp(
    options.maxPerSourceType ?? DEFAULT_MAX_SOURCE_RATIO,
    0,
    1,
  );
  const minDomainsInFirst10 = Math.max(
    1,
    options.minDomainsInFirst10 ?? DEFAULT_MIN_DOMAINS_FIRST_TEN,
  );
  const exploratoryRatio = clamp(
    options.exploratoryRatio ?? DEFAULT_EXPLORATORY_RATIO,
    0,
    1,
  );

  if (items.length === 0) {
    return [];
  }

  const deduped = [...new Map(items.map((item) => [item.url, item])).values()];
  const exploratoryUrls = await classifyExploratory(deduped, deps);
  const exploratoryItems = deduped.filter((item) => exploratoryUrls.has(item.url));
  const coreItems = deduped.filter((item) => !exploratoryUrls.has(item.url));

  const targetExploratory = Math.ceil(deduped.length * exploratoryRatio);
  const selected: FeedItem[] = [];

  for (const item of exploratoryItems) {
    if (selected.length >= targetExploratory) {
      break;
    }
    selected.push(item);
  }

  for (const item of coreItems) {
    selected.push(item);
  }

  for (const item of exploratoryItems) {
    if (!selected.some((existing) => existing.url === item.url)) {
      selected.push(item);
    }
  }

  const withSourceDiversity = enforceSourceRatio(selected, maxSourceRatio);
  const withDomainDiversity = enforceDomainDiversity(
    withSourceDiversity,
    minDomainsInFirst10,
  );

  return withDomainDiversity;
}

export function getPage(
  assembled: FeedItem[],
  page: number,
  pageSize: number = DEFAULT_PAGE_SIZE,
): FeedItem[] {
  if (page < 1 || pageSize < 1) {
    return [];
  }

  const start = (page - 1) * pageSize;
  if (start >= assembled.length) {
    return [];
  }

  return assembled.slice(start, start + pageSize);
}
