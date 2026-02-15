import type { FeatureModule } from '../../infra/ui/feature-registry.ts';
import { sendMessage } from '../../infra/messaging/rpc.ts';
import { createLogger } from '../../infra/logging/logger.ts';
import { extractJsonFromLlm } from '../../infra/llm/extract-json.ts';
import { detectCommentInputs } from './reply-detector.ts';
import { ToneProfiler, type ToneProfile } from './tone-profiler.ts';
import { ReplyGenerator } from './reply-generator.ts';

const SOCIAL_PLATFORMS = ['github.com', 'linkedin.com'];
const log = createLogger('feature:auto-interactions');

let injectedButtons: HTMLButtonElement[] = [];
let toneProfiler: ToneProfiler | null = null;
let replyGenerator: ReplyGenerator | null = null;

export function extractThreadContext(platform: string): string {
  const selectors: Record<string, string> = {
    'github.com': '.timeline-comment .comment-body',
    'linkedin.com': '.feed-shared-update-v2__description',
  };
  const selector = selectors[platform];
  if (!selector) {
    return '';
  }
  const elements = document.querySelectorAll(selector);
  return [...elements]
    .map((el) => (el.textContent ?? '').trim())
    .filter(Boolean)
    .join('\n\n');
}

export function findCommentInput(
  inputSelector: string,
): HTMLTextAreaElement | HTMLElement | null {
  return document.querySelector(inputSelector);
}

const autoInteractionsModule: FeatureModule = {
  id: 'auto-interactions',
  shouldActivate: (url) => {
    try {
      const domain = new URL(url).hostname;
      return SOCIAL_PLATFORMS.some((platform) => domain.includes(platform));
    } catch (e) {
      log.error('shouldActivate failed', e);
      return false;
    }
  },
  mount: (container) => {
    if (typeof window === 'undefined') {
      return;
    }

    toneProfiler = new ToneProfiler({
      llmAnalyzeTone: async (texts) => {
        const response = await sendMessage('requestCompletion', {
          messages: [
            {
              role: 'system',
              content:
                'Analyze the writing tone of these texts. Return JSON: {formality: "formal"|"casual"|"mixed", verbosity: "concise"|"detailed"|"mixed", sentiment: "positive"|"neutral"|"critical", commonPhrases: []}',
            },
            { role: 'user', content: JSON.stringify(texts) },
          ],
          featureId: 'auto-interactions',
        });
         try {
           return JSON.parse(extractJsonFromLlm(response)) as ToneProfile;
         } catch (e) {
           log.error('tone analysis failed', e);
           return {
             formality: 'mixed',
             verbosity: 'mixed',
             sentiment: 'neutral',
             commonPhrases: [],
           };
         }
      },
      loadProfile: async () => undefined,
      saveProfile: async () => {},
    });

    replyGenerator = new ReplyGenerator(
      {
        llmGenerateReply: async (params) => {
          const response = await sendMessage('requestCompletion', {
            messages: [
              {
                role: 'system',
                content: `Generate a reply matching this tone profile: ${JSON.stringify(
                  params.toneProfile,
                )}. Platform: ${params.platform}. ${
                  params.maxLength ? `Max ${params.maxLength} chars.` : ''
                }`,
              },
              { role: 'user', content: params.threadContext },
            ],
            featureId: 'auto-interactions',
          });
          return response;
        },
      },
      { 'twitter.com': 280 },
    );

    const detectedInputs = detectCommentInputs(window.location.href);

    injectedButtons = detectedInputs.map((detected, index) => {
      const button = container.ownerDocument.createElement('button');
      button.type = 'button';
      button.textContent = 'Draft Reply';
      button.dataset.platform = detected.platform;
      button.dataset.inputSelector = detected.element;
      button.dataset.replyButtonId = `auto-interactions-${index}`;

      button.addEventListener('click', () => {
        void (async () => {
          if (!toneProfiler || !replyGenerator) {
            return;
          }
          try {
            button.textContent = 'Generating...';
            button.disabled = true;
            const threadContext = extractThreadContext(detected.platform);
            const toneProfile = await toneProfiler.refresh([]);
            const reply = await replyGenerator.generate({
              threadContext,
              toneProfile,
              platform: detected.platform,
            });
            if (reply) {
              const input = findCommentInput(detected.element);
              if (input) {
                if (input instanceof HTMLTextAreaElement) {
                  input.value = reply;
                } else if ('innerText' in input) {
                  input.innerText = reply;
                }
             }
           }
           } catch (e) {
             log.error('reply generation failed', e);
           } finally {
            button.textContent = 'Draft Reply';
            button.disabled = false;
          }
        })();
      });

      container.append(button);
      return button;
    });
  },
  unmount: () => {
    for (const button of injectedButtons) {
      button.remove();
    }
    injectedButtons = [];
    toneProfiler = null;
    replyGenerator = null;
  },
};

export default autoInteractionsModule;
