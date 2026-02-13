import type { FeatureModule } from '../../infra/ui/feature-registry.ts';
import { sendMessage } from '../../infra/messaging/rpc.ts';
import type { UserSignal } from '../../infra/messaging/contracts.ts';
import {
  createUpNextBubbleController,
  type UpNextBubbleController,
} from './up-next-bubble.ts';

const BUBBLE_ATTR = 'data-predictive-preload-bubble';

let bubbleElement: HTMLDivElement | null = null;
let controller: UpNextBubbleController | null = null;

function toDomain(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

function createBubbleElement(container: HTMLElement): HTMLDivElement {
  const bubble = document.createElement('div');
  bubble.setAttribute(BUBBLE_ATTR, 'true');
  bubble.style.cssText = [
    'position: fixed',
    'right: 16px',
    'bottom: 16px',
    'width: 320px',
    'padding: 12px 14px',
    'border-radius: 12px',
    'border: 1px solid rgba(36, 54, 81, 0.2)',
    'background: linear-gradient(160deg, #fffaf3 0%, #f5f9ff 100%)',
    'box-shadow: 0 12px 28px rgba(15, 23, 42, 0.18)',
    'font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    'z-index: 2147483647',
    'display: none',
  ].join(';');

  const title = document.createElement('div');
  title.setAttribute('data-role', 'up-next-title');
  title.style.cssText =
    'font-size: 14px; font-weight: 700; color: #13233a; margin-bottom: 6px;';

  const summary = document.createElement('div');
  summary.setAttribute('data-role', 'up-next-summary');
  summary.style.cssText =
    'font-size: 12px; line-height: 1.35; color: #31435f; margin-bottom: 8px;';

  const actions = document.createElement('div');
  actions.style.cssText =
    'display: flex; align-items: center; justify-content: space-between; gap: 10px;';

  const navigateButton = document.createElement('button');
  navigateButton.textContent = 'Open Up Next';
  navigateButton.type = 'button';
  navigateButton.style.cssText =
    'border: none; border-radius: 8px; padding: 6px 10px; cursor: pointer; background: #1f4f8c; color: #ffffff; font-size: 12px; font-weight: 600;';
  navigateButton.addEventListener('click', () => {
    controller?.navigate();
  });

  const dismissButton = document.createElement('button');
  dismissButton.textContent = 'x';
  dismissButton.type = 'button';
  dismissButton.setAttribute('aria-label', 'Dismiss up next bubble');
  dismissButton.style.cssText =
    'border: none; background: transparent; color: #3f4f63; font-size: 14px; font-weight: 700; cursor: pointer;';
  dismissButton.addEventListener('click', () => {
    controller?.dismiss();
    renderBubble(bubble);
  });

  actions.appendChild(navigateButton);
  actions.appendChild(dismissButton);
  bubble.appendChild(title);
  bubble.appendChild(summary);
  bubble.appendChild(actions);
  container.appendChild(bubble);

  return bubble;
}

function renderBubble(element: HTMLDivElement): void {
  if (!controller) {
    return;
  }

  const state = controller.getState();
  const title = element.querySelector('[data-role="up-next-title"]');
  const summary = element.querySelector('[data-role="up-next-summary"]');

  if (!state.visible || !state.prediction || !state.summary) {
    element.style.display = 'none';
    if (title) title.textContent = '';
    if (summary) summary.textContent = '';
    return;
  }

  element.style.display = 'block';
  if (title) title.textContent = state.prediction.title;
  if (summary) summary.textContent = state.summary;
}

const predictivePreloadModule: FeatureModule = {
  id: 'predictive-preload',
  shouldActivate: () => true,
  mount: (container) => {
    if (bubbleElement) {
      return;
    }

    controller = createUpNextBubbleController({
      onNavigate: (url) => {
        window.location.assign(url);
      },
      onDismiss: (prediction) => {
        const signal: UserSignal = {
          type: 'bounce',
          url: prediction.url,
          domain: toDomain(prediction.url),
          value: -1,
          timestamp: Date.now(),
        };
        void sendMessage('reportSignal', signal);
      },
    });

    bubbleElement = createBubbleElement(container);
    renderBubble(bubbleElement);
  },
  unmount: () => {
    bubbleElement?.remove();
    bubbleElement = null;
    controller = null;
  },
};

export default predictivePreloadModule;
