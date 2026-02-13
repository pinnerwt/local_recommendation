import { parseHTML } from 'linkedom';
import type { ExtractionPlan } from '../messaging/contracts.ts';
import { MarkdownConverter } from './markdown-converter.ts';

export interface InterpretResult {
  success: boolean;
  fallbackUsed: boolean;
  data?: Record<string, string | number>;
  content?: string;
}

type TransformOp = (raw: string) => string | number;

const TRANSFORMS: Record<string, TransformOp> = {
  extractNumber: (raw) => {
    const match = raw.match(/-?\d+(\.\d+)?/);
    return match ? Number(match[0]) : 0;
  },
  extractText: (raw) => raw.trim(),
  trim: (raw) => raw.trim(),
};

export class ExtractionPlanInterpreter {
  private readonly fallbackConverter = new MarkdownConverter();

  execute(html: string, plan: ExtractionPlan): InterpretResult {
    const { document } = parseHTML(html);

    for (const selector of plan.stripSelectors) {
      for (const el of document.querySelectorAll(selector)) {
        el.remove();
      }
    }

    const data = this.extractSelectors(document, plan);
    const selectorsFailed = Object.keys(plan.selectors).length > 0
      && Object.values(data).every((v) => v === undefined);

    const contentEl = plan.contentSelector
      ? document.querySelector(plan.contentSelector)
      : null;

    if (selectorsFailed && !contentEl) {
      return {
        success: false,
        fallbackUsed: true,
        content: this.fallbackConverter.convert(html),
      };
    }

    const transformedData = this.applyTransforms(data, plan.transforms);
    const content = contentEl ? contentEl.textContent?.trim() ?? '' : '';

    return {
      success: true,
      fallbackUsed: false,
      data: transformedData,
      content,
    };
  }

  private extractSelectors(
    document: Document,
    plan: ExtractionPlan,
  ): Record<string, string | undefined> {
    const result: Record<string, string | undefined> = {};
    for (const [field, selector] of Object.entries(plan.selectors)) {
      const el = document.querySelector(selector);
      result[field] = el?.textContent ?? undefined;
    }
    return result;
  }

  private applyTransforms(
    data: Record<string, string | undefined>,
    transforms: ExtractionPlan['transforms'],
  ): Record<string, string | number> {
    const result: Record<string, string | number> = {};
    for (const [field, raw] of Object.entries(data)) {
      if (raw === undefined) continue;
      result[field] = raw;
    }

    for (const { field, op } of transforms) {
      const value = result[field];
      if (value === undefined) continue;
      const transform = TRANSFORMS[op];
      if (transform) {
        result[field] = transform(String(value));
      }
    }

    return result;
  }
}
