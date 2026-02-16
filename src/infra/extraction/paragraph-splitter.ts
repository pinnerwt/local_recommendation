export const MAX_PARAGRAPHS = 15;
export const MIN_PARAGRAPH_LENGTH = 50;
export const MAX_PARAGRAPH_LENGTH = 1500;

export interface ParagraphSplitterDeps {
  getContentElement: () => HTMLElement | null;
  getStripSelectors: () => string[];
}

export function splitIntoParagraphs(deps: ParagraphSplitterDeps): string[] {
  const element = deps.getContentElement();
  if (!element) {
    return [];
  }

  const clone = element.cloneNode(true) as HTMLElement;
  const stripSelectors = deps.getStripSelectors();

  for (const selector of stripSelectors) {
    const elementsToRemove = clone.querySelectorAll(selector);
    for (const el of elementsToRemove) {
      el.remove();
    }
  }

  const blockSelectors = 'p, li, blockquote, h1, h2, h3, h4, h5, h6, td, figcaption, pre, details > summary';
  const blockElements = clone.querySelectorAll(blockSelectors);

  let paragraphs: string[] = [];

  if (blockElements.length > 0) {
    for (const el of blockElements) {
      const text = (el.textContent ?? '').trim();
      if (text.length >= MIN_PARAGRAPH_LENGTH) {
        const truncated = text.length > MAX_PARAGRAPH_LENGTH
          ? text.slice(0, MAX_PARAGRAPH_LENGTH)
          : text;
        paragraphs.push(truncated);
      }
    }
  }

  if (paragraphs.length === 0) {
    const fullText = (clone.textContent ?? '').trim();
    const parts = fullText.split('\n\n');
    for (const part of parts) {
      const text = part.trim();
      if (text.length >= MIN_PARAGRAPH_LENGTH) {
        const truncated = text.length > MAX_PARAGRAPH_LENGTH
          ? text.slice(0, MAX_PARAGRAPH_LENGTH)
          : text;
        paragraphs.push(truncated);
      }
    }
  }

  paragraphs.sort((a, b) => b.length - a.length);
  return paragraphs.slice(0, MAX_PARAGRAPHS);
}
