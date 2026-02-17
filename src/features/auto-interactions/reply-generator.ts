import { createLogger } from '../../infra/logging/logger.ts';
import type { ToneProfile } from '../../infra/tone/types.ts';

export interface ReplyGeneratorDeps {
  llmGenerateReply: (params: {
    threadContext: string;
    toneProfile: ToneProfile;
    platform: string;
    maxLength?: number;
  }) => Promise<string>;
}

export interface PlatformLimits {
  [platform: string]: number;
}

export interface GenerateReplyParams {
  threadContext: string;
  toneProfile: ToneProfile;
  platform: string;
  maxLength?: number;
}

const log = createLogger('feature:auto-interactions');

export class ReplyGenerator {
  constructor(
    private readonly deps: ReplyGeneratorDeps,
    private readonly platformLimits: PlatformLimits = {},
  ) {}

  async generate(params: GenerateReplyParams): Promise<string> {
    const maxLength = params.maxLength ?? this.platformLimits[params.platform];

    try {
      const reply = await this.deps.llmGenerateReply({
        threadContext: params.threadContext,
        toneProfile: params.toneProfile,
        platform: params.platform,
        maxLength,
      });

      if (typeof maxLength === 'number' && reply.length > maxLength) {
       return reply.slice(0, maxLength);
       }

       return reply;
     } catch (e) {
       log.error('reply generation failed', e);
       return '';
     }
  }

  async regenerate(params: GenerateReplyParams): Promise<string> {
    return this.generate(params);
  }
}
