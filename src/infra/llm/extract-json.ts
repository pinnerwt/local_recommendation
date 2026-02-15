export function extractJsonFromLlm(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/```(?:json|JSON)?\s*\n?([\s\S]*?)\n?\s*```/);
  if (match) {
    const content = match[1] ?? '';
    return content.trim();
  }
  return trimmed;
}
