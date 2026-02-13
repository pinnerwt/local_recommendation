import { registerMessageHandlers } from './handlers.ts';
import { registerIconToggle } from './icon-toggle.ts';
import { JobScheduler } from '../../infra/jobs/scheduler.ts';
import { OffscreenManager } from '../../infra/offscreen/offscreen-manager.ts';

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

  new JobScheduler({
    ensure: () => offscreenManager.ensureCreated(),
    close: () => offscreenManager.destroy(),
  });

  registerMessageHandlers();
  registerIconToggle();
});
