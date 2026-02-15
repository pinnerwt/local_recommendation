export async function generateFingerprint(): Promise<string> {
  const raw = [
    chrome.runtime.id,
    navigator.userAgent,
    `${screen.width}x${screen.height}`,
  ].join('|');

  const encoder = new TextEncoder();
  const data = encoder.encode(raw);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}
