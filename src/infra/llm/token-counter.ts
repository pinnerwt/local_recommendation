import { encode } from 'gpt-tokenizer';
import type { CompletionRequest, TokenUsage } from '../messaging/contracts.ts';

type UsageFeatureId = CompletionRequest['featureId'];

export class TokenCounter {
  private readonly usageRecords: TokenUsage[] = [];

  countTokens(text: string): number {
    return encode(text).length;
  }

  recordUsage(
    featureId: UsageFeatureId,
    inputText: string,
    outputText: string,
  ): TokenUsage {
    const usage: TokenUsage = {
      featureId,
      inputTokens: this.countTokens(inputText),
      outputTokens: this.countTokens(outputText),
      timestamp: Date.now(),
    };
    this.usageRecords.push(usage);
    return usage;
  }

  getUsageRecords(): TokenUsage[] {
    return [...this.usageRecords];
  }

  getUsageByFeature(featureId: UsageFeatureId): TokenUsage[] {
    return this.usageRecords.filter((usage) => usage.featureId === featureId);
  }
}
