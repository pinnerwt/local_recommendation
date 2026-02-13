export function computeReadabilityScore(html: string): number {
  const textContent = extractTextContent(html);
  const textLength = textContent.length;
  const htmlLength = html.length;

  if (htmlLength === 0) return 0;

  const textToMarkupRatio = textLength / htmlLength;
  const paragraphCount = countTag(html, 'p');
  const headingCount = countTag(html, 'h1') + countTag(html, 'h2') + countTag(html, 'h3');
  const linkCount = countTag(html, 'a');
  const navCount = countTag(html, 'nav') + countTag(html, 'footer') + countTag(html, 'sidebar');

  const avgParagraphLength = paragraphCount > 0 ? textLength / paragraphCount : 0;

  const ratioScore = clamp(textToMarkupRatio * 100, 0, 40);
  const structureScore = clamp((headingCount * 5 + paragraphCount * 3), 0, 30);
  const densityScore = clamp(avgParagraphLength > 50 ? 20 : avgParagraphLength * 0.4, 0, 20);
  const navPenalty = clamp(navCount * 5 + (linkCount > paragraphCount * 3 ? 10 : 0), 0, 30);

  const raw = ratioScore + structureScore + densityScore - navPenalty;
  return clamp(Math.round(raw), 0, 100);
}

function extractTextContent(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function countTag(html: string, tag: string): number {
  const regex = new RegExp(`<${tag}[\\s>]`, 'gi');
  return (html.match(regex) ?? []).length;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
