import type { FeatureModule } from '../../infra/ui/feature-registry.ts';
import { detectCommentInputs } from './reply-detector.ts';

const SOCIAL_PLATFORMS = ['github.com', 'linkedin.com'];

let injectedButtons: HTMLButtonElement[] = [];

const autoInteractionsModule: FeatureModule = {
  id: 'auto-interactions',
  shouldActivate: (url) => {
    try {
      const domain = new URL(url).hostname;
      return SOCIAL_PLATFORMS.some((platform) => domain.includes(platform));
    } catch {
      return false;
    }
  },
  mount: (container) => {
    if (typeof window === 'undefined') {
      return;
    }

    const detectedInputs = detectCommentInputs(window.location.href);

    injectedButtons = detectedInputs.map((detected, index) => {
      const button = container.ownerDocument.createElement('button');
      button.type = 'button';
      button.textContent = 'Draft Reply';
      button.dataset.platform = detected.platform;
      button.dataset.inputSelector = detected.element;
      button.dataset.replyButtonId = `auto-interactions-${index}`;
      container.append(button);
      return button;
    });
  },
  unmount: () => {
    for (const button of injectedButtons) {
      button.remove();
    }
    injectedButtons = [];
  },
};

export default autoInteractionsModule;
