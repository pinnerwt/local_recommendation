export function stripThinkTags(text: string): string {
  // 1. Strip closed blocks: <think>...</think> (non-greedy, case-insensitive, multiline)
  let result = text.replace(/<think[^>]*>[\s\S]*?<\/think>/gi, '');
  // 2. Strip unclosed trailing: <think>... (streaming case - no closing tag yet)
  result = result.replace(/<think[^>]*>[\s\S]*$/gi, '');
  // 3. Trim leading whitespace from result
  return result.trimStart();
}
