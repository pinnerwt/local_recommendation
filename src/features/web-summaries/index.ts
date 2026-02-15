import type { FeatureModule } from '../../infra/ui/feature-registry.ts';
import { sendMessage } from '../../infra/messaging/rpc.ts';
import type { ExtractionPlan } from '../../infra/messaging/contracts.ts';
import { createLogger } from '../../infra/logging/logger.ts';
import { extractJsonFromLlm } from '../../infra/llm/extract-json.ts';
import { LiveThread } from './live-thread.ts';
import { detectSearchQuery } from './query-detector.ts';
import { summarizeQuery, type SummarizerDeps } from './summarizer.ts';

let panelElement: HTMLDivElement | null = null;
const log = createLogger('feature:web-summaries');

function extractSearchResults(plan?: ExtractionPlan): Array<{ url: string; title: string }> {
  const selector = plan?.primaryLinkSelector ?? 'a[href]';
  return [...document.querySelectorAll(selector)]
    .filter((el): el is HTMLAnchorElement => el instanceof HTMLAnchorElement)
    .map((a) => ({
      url: a.href,
      title: (a.textContent ?? '').trim(),
    }))
    .filter((link) => link.url.startsWith('http'))
    .slice(0, 10);
}

const webSummariesModule: FeatureModule = {
  id: 'web-summaries',
  shouldActivate: (url, _context) => detectSearchQuery(url) !== null,
  mount: (container, plan) => {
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
      fetchResults: async (_query) => extractSearchResults(plan),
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
