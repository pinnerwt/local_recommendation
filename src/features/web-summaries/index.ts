import type { FeatureModule } from '../../infra/ui/feature-registry.ts';
import { LiveThread } from './live-thread.ts';
import { detectSearchQuery } from './query-detector.ts';

let panelElement: HTMLDivElement | null = null;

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

    action.addEventListener('click', () => {
      const state = thread.getState();
      if (state.expanded) {
        thread.collapse();
        action.textContent = 'View Summary';
      } else {
        thread.expand();
        action.textContent = 'Hide Summary';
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
