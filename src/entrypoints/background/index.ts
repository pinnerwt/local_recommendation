import { registerMessageHandlers, registerStreamHandler, createStreamHandlerDeps, createBackgroundHandlerDeps } from './handlers.ts';
import { registerIconToggle } from './icon-toggle.ts';
import { JobScheduler } from '../../infra/jobs/scheduler.ts';
import { OffscreenManager } from '../../infra/offscreen/offscreen-manager.ts';
import { TemporalPatternDetector } from '../../infra/recommendation/temporal-patterns.ts';
import { WorkspacePreparer } from '../../features/temporal-routines/workspace-preparer.ts';
import { DigitalConcierge } from '../../features/temporal-routines/concierge.ts';
import {
  getFeatureToggles,
  getRecentHistory,
  getTrendingContent,
  isDomainMuted,
  getSubscriptionStatus,
  setTemporalPatterns,
} from '../../infra/storage/state-store.ts';
import { sendMessage } from '../../infra/messaging/rpc.ts';
import { denseCosineSimilarity } from '../../infra/vector-store/vector-store.ts';
import { shouldRefreshLicense } from '../../infra/subscription/license.ts';
import { createLogger } from '../../infra/logging/logger.ts';
import { openDatabase } from '../../infra/memory/db.ts';
import { migrateFromChromeStorage } from '../../infra/memory/migration.ts';
import { runCleanup } from '../../infra/memory/lifecycle.ts';
import { executeSyncCycle } from './sync-runner.ts';

const log = createLogger('bg:alarms');

export async function applyBreathingLightToTabs(tabUrl: string): Promise<void> {
  try {
    const tabs = await chrome.tabs.query({ url: tabUrl });
    for (const tab of tabs) {
      if (tab.id) {
        await chrome.tabs.sendMessage(tab.id, { type: 'enableBreathingLight' });
      }
    }
  } catch (e) {
    log.error('failed to apply breathing light', e);
  }
}

type OffscreenReason = chrome.offscreen.CreateParameters['reasons'][number];

function toOffscreenReasons(reasons: string[]): OffscreenReason[] {
  const mapped = reasons.flatMap((reason) => {
    if (reason === 'WORKERS') {
      return ['WORKERS' as OffscreenReason];
    }
    return [];
  });

  return mapped.length > 0 ? mapped : ['WORKERS' as OffscreenReason];
}

async function hasOffscreenDocument(url: string): Promise<boolean> {
  const runtime = chrome.runtime as typeof chrome.runtime & {
    getContexts?: (filter: {
      contextTypes: string[];
      documentUrls: string[];
    }) => Promise<unknown[]>;
  };

  if (!runtime.getContexts) {
    return false;
  }

  const contexts = await runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(url)],
  });

  return contexts.length > 0;
}

export default defineBackground(() => {
  log.info('side panel behavior configured');
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

  const { deps: handlerDeps, processEngagementBatch } = createBackgroundHandlerDeps();

  void (async () => {
    try {
      await openDatabase();
      await migrateFromChromeStorage();
      log.info('IndexedDB initialized and migration checked');
    } catch (e) {
      log.error('IndexedDB initialization failed', e);
      try {
        const { memoryBackend } = await import('../../infra/storage/settings.ts');
        await memoryBackend.setValue('chrome-storage');
      } catch {}
    }
  })();

  chrome.runtime.onInstalled.addListener(() => {
    chrome.alarms.create('license-refresh', { periodInMinutes: 720 });
    chrome.alarms.create('job:memory-cleanup', { periodInMinutes: 360 });
    chrome.alarms.create('job:memory-sync', { periodInMinutes: 30 });
    chrome.alarms.create('job:preference-batch', { periodInMinutes: 5 });
  });

  chrome.alarms.onAlarm.addListener(async (alarm) => {
    log.info('alarm fired', { name: alarm.name });
    try {
      if (alarm.name === 'license-refresh') {
        await sendMessage('refreshLicense');
      } else if (alarm.name === 'job:memory-cleanup') {
        let offscreenActive = false;
        try {
          const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT' as chrome.runtime.ContextType] });
          offscreenActive = contexts.length > 0;
        } catch { offscreenActive = false; }
        if (offscreenActive) {
          log.info('cleanup deferred: recommendation pipeline active');
        } else {
          await runCleanup();
          log.info('memory cleanup completed');
        }
      } else if (alarm.name === 'job:memory-sync') {
        const status = await getSubscriptionStatus();
        if (status.tier === 'free') {
          log.info('sync skipped: free tier');
        } else {
          await executeSyncCycle(log);
        }
      } else if (alarm.name === 'job:preference-batch') {
        await processEngagementBatch();
        log.info('engagement batch processed');
      }
    } catch (e) {
      log.error('alarm handler failed', e);
    }
  });

  chrome.runtime.onStartup.addListener(async () => {
    log.info('startup: checking license refresh');
    try {
      const status = await getSubscriptionStatus();
      if (shouldRefreshLicense(status)) {
        await sendMessage('refreshLicense');
      }
    } catch (e) {
      log.error('startup license check failed', e);
    }
  });

  self.addEventListener('online', async () => {
    log.info('connectivity restored, triggering sync');
    try {
      const status = await getSubscriptionStatus();
      if (status.tier !== 'free') {
        await executeSyncCycle(log);
      }
    } catch (e) {
      log.error('online sync trigger failed', e);
    }
  });

  chrome.tabs.onUpdated.addListener(async (_tabId, changeInfo) => {
    if (changeInfo.url && changeInfo.url.includes('/success')) {
      log.info('checkout success URL detected, refreshing license');
      try {
        await sendMessage('refreshLicense');
      } catch (e) {
        log.error('checkout detection failed', e);
      }
    }
  });

  const offscreenManager = new OffscreenManager({
    createDocument: async (options) => {
      await chrome.offscreen.createDocument({
        ...options,
        url: chrome.runtime.getURL(options.url),
        reasons: toOffscreenReasons(options.reasons),
      });
    },
    closeDocument: async () => {
      await chrome.offscreen.closeDocument();
    },
    hasDocument: async () => hasOffscreenDocument('/entrypoints/offscreen.html'),
  });

  const scheduler = new JobScheduler({
    ensure: () => offscreenManager.ensureCreated(),
    close: () => offscreenManager.destroy(),
  });

  const embedTexts = async (texts: string[]): Promise<number[][]> => {
    return sendMessage('embedTexts', { texts });
  };

  const detector = new TemporalPatternDetector({ embedTexts });
  const preparer = new WorkspacePreparer({
    openTab: async (url) => {
      await chrome.tabs.create({ url, active: false });
    },
    getUrlsForTopics: async (topics) => {
      const trending = await getTrendingContent();
      if (topics.length === 0) return [];

      const patternEmbeddings = await embedTexts(topics);
      const matchingUrls: string[] = [];

      for (const item of trending) {
        if (item.topics.length === 0) continue;
        const itemEmbeddings = await embedTexts(item.topics);
        let matches = false;
        for (const itemEmb of itemEmbeddings) {
          for (const patternEmb of patternEmbeddings) {
            if (denseCosineSimilarity(itemEmb, patternEmb) > 0.6) {
              matches = true;
              break;
            }
          }
          if (matches) break;
        }
        if (matches) {
          matchingUrls.push(item.url);
          if (matchingUrls.length >= 3) break;
        }
      }
      return matchingUrls;
    },
    applyBreathingLight: applyBreathingLightToTabs,
    isDomainMuted,
    getNow: () => Date.now(),
  });

  const concierge = new DigitalConcierge({
    sendNotification: async (title, message) => {
      await chrome.notifications.create({
        type: 'basic',
        iconUrl: '/icons/active-48.png',
        title,
        message,
      });
    },
    isRoutineNotificationEnabled: async () => {
      const toggles = await getFeatureToggles();
      return toggles['temporal-routines'];
    },
  });

  void scheduler.schedule('temporal-check', { periodInMinutes: 30 });
  scheduler.on('temporal-check', async () => {
    const history = await getRecentHistory();
    const events = history.map((entry) => ({
      timestamp: entry.lastVisit,
      topics: entry.topics,
      domain: entry.domain,
    }));
    const patterns = await detector.detect(events);

    if (patterns.length > 0) {
      const now = Date.now();
      await setTemporalPatterns(patterns.map((p) => ({
        timeSlot: p.timeSlot,
        days: p.days,
        topics: p.topics,
        confidence: p.confidence,
        detectedAt: now,
      })));
    }

    for (const pattern of patterns) {
      let firstDomain: string | undefined;
      if (pattern.topics.length > 0) {
        const patternEmbeddings = await embedTexts(pattern.topics);
        for (const entry of history) {
          if (entry.topics.length === 0) continue;
          const entryEmbeddings = await embedTexts(entry.topics);
          let matches = false;
          for (const eEmb of entryEmbeddings) {
            for (const pEmb of patternEmbeddings) {
              if (denseCosineSimilarity(eEmb, pEmb) > 0.6) {
                matches = true;
                break;
              }
            }
            if (matches) break;
          }
          if (matches) {
            firstDomain = entry.domain;
            break;
          }
        }
      }
      if (!firstDomain) {
        continue;
      }
      await preparer.prepareForRoutine(pattern, firstDomain);
      await concierge.morningBriefing(`${firstDomain}:${pattern.timeSlot}`);
    }
  });

  registerMessageHandlers(handlerDeps);
  registerStreamHandler(createStreamHandlerDeps());
  registerIconToggle();
});
