import type { FeatureModule } from '../../infra/ui/feature-registry.ts';
import { sendMessage } from '../../infra/messaging/rpc.ts';
import { createLogger } from '../../infra/logging/logger.ts';
import { extractJsonFromLlm } from '../../infra/llm/extract-json.ts';
import { LiveThread } from './live-thread.ts';
import { detectSearchQuery } from './query-detector.ts';
import { summarizeQuery, type SummarizerDeps } from './summarizer.ts';

let panelElement: HTMLDivElement | null = null;
const log = createLogger('feature:web-summaries');

function extractSearchResults(): Array<{ url: string; title: string }> {
  const googleLinks = [...document.querySelectorAll('a:has(h3)')].map((anchor) => ({
    url: (anchor as HTMLAnchorElement).href,
    title: anchor.querySelector('h3')?.textContent ?? '',
  }));

  if (googleLinks.length > 0) {
    return googleLinks.filter((link) => link.url.startsWith('http')).slice(0, 10);
  }

  const bingLinks = [...document.querySelectorAll('.b_algo a')].map((anchor) => ({
    url: (anchor as HTMLAnchorElement).href,
    title: (anchor.textContent ?? '').trim(),
  }));

  if (bingLinks.length > 0) {
    return bingLinks.filter((link) => link.url.startsWith('http')).slice(0, 10);
  }

  const duckDuckGoLinks = [...document.querySelectorAll('.result__a')].map((anchor) => ({
    url: (anchor as HTMLAnchorElement).href,
    title: (anchor.textContent ?? '').trim(),
  }));

  return duckDuckGoLinks.filter((link) => link.url.startsWith('http')).slice(0, 10);
}

const webSummariesModule: FeatureModule = {
  id: 'web-summaries',
  shouldActivate: (url, _context) => detectSearchQuery(url) !== null,
  mount: (container) => {
    if (panelElement) {
      return;
    }

    const panel = document.createElement('div');
    panel.setAttribute('data-feature', 'web-summaries');

    const title = document.createElement('strong');
    title.textContent = 'Web Summary';

    const action = document.createElement('button');
    action.type = 'button';
    action.textContent = 'View Summary';

    const status = document.createElement('p');
    status.textContent = 'Ready';

    const thread = new LiveThread((state) => {
      if (state.loading) {
        status.textContent = 'Analyzing sources...';
        return;
      }

      if (state.error) {
        status.textContent = state.error;
        return;
      }

      status.textContent = state.result ? 'Summary ready' : 'Ready';
    });

    const query = detectSearchQuery(window.location.href);
    const deps: SummarizerDeps = {
      fetchResults: async (_query) => extractSearchResults(),
      extractContent: async (url) =>
        sendMessage('requestCompletion', {
          messages: [
            {
              role: 'system',
              content:
                'Summarize what content a user would find at this URL in 2-3 sentences based on the URL and context.',
            },
            { role: 'user', content: url },
          ],
          featureId: 'web-summaries',
        }),
      llmSummarize: async (searchQuery, sources) => {
        const response = await sendMessage('requestCompletion', {
          messages: [
            {
              role: 'system',
              content:
                'You are a search result summarizer. Given a query and source contents, produce a consolidated summary as bullet points with citation numbers. Return JSON: { bullets: [{text, citations: [1,2,...]}], sources: [{index, url, title}] }',
            },
            { role: 'user', content: JSON.stringify({ query: searchQuery, sources }) },
          ],
          featureId: 'web-summaries',
        });

         try {
           return JSON.parse(extractJsonFromLlm(response));
         } catch (e) {
           log.error('summarization response parsing failed', e);
           return { bullets: [], sources: [] };
         }
      },
    };

    action.addEventListener('click', () => {
      const state = thread.getState();
      if (state.expanded) {
        thread.collapse();
        action.textContent = 'View Summary';
        return;
      }

      thread.expand();
      action.textContent = 'Hide Summary';

      if (!state.result && query) {
        thread.startLoading(query.query);
        void summarizeQuery(query.query, deps)
          .then((result) => {
            thread.setResult(result);
          })
          .catch((error: unknown) => {
            thread.setError(error instanceof Error ? error.message : 'Summarization failed');
          });
      }
    });

    panel.append(title, action, status);
    container.appendChild(panel);
    panelElement = panel;
  },
  unmount: () => {
    panelElement?.remove();
    panelElement = null;
  },
};

export default webSummariesModule;
export { extractSearchResults };
