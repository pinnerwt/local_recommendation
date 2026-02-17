import Tagger from 'wink-pos-tagger';

const tagger = new Tagger();

// F = (noun+adj+prep+det−pron−verb−adv−interj+N)/(2×N)
export function computeHeylighenFScore(text: string): number {
  const tokens = tagger.tagSentence(text);
  const posTokens = tokens.filter(
    (t) => t.pos && t.tag !== 'punctuation',
  );
  const N = posTokens.length;
  if (N === 0) return 0.5;

  let noun = 0;
  let adj = 0;
  let prep = 0;
  let det = 0;
  let pron = 0;
  let verb = 0;
  let adv = 0;
  let interj = 0;

  for (const t of posTokens) {
    const pos = t.pos as string;
    if (/^NN/.test(pos)) noun++;
    else if (/^JJ/.test(pos)) adj++;
    else if (pos === 'IN') prep++;
    else if (pos === 'DT') det++;
    else if (/^(PRP|WP)/.test(pos)) pron++;
    else if (/^(VB|MD)/.test(pos)) verb++;
    else if (/^(RB|WRB)/.test(pos)) adv++;
    else if (pos === 'UH') interj++;
  }

  const F =
    (noun + adj + prep + det - pron - verb - adv - interj + N) / (2 * N);
  return Math.max(0, Math.min(1, F));
}

export function computeLexicalFormality(text: string): number {
  const lower = text.toLowerCase();
  const words = lower.split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) return 0.5;

  const contractionCount = (
    lower.match(/\b\w+n't\b|\b\w+'(re|ve|ll|d|m|s)\b/g) ?? []
  ).length;
  const pronounCount = (
    lower.match(/\b(i|me|my|mine|myself|you|your|yours|yourself|we|us|our|ours|ourselves)\b/g) ?? []
  ).length;
  const exclamationCount = (text.match(/!/g) ?? []).length;
  const slangCount = (
    lower.match(
      /\b(lol|omg|btw|idk|smh|tbh|ngl|bruh|gonna|wanna|gotta|kinda|sorta|dunno|yeah|yep|nope|hey|yo|ain't|imo|fr|nah)\b/g,
    ) ?? []
  ).length;

  const informalDensity =
    (contractionCount + pronounCount + exclamationCount + slangCount) /
    words.length;

  return Math.max(0, Math.min(1, 1 - informalDensity * 3));
}

// α = min(wordCount/200, 0.7), result = α×fScore + (1-α)×lexical
export function computeFormality(text: string): number {
  if (!text || text.trim().length === 0) return 0.5;

  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  const wordCount = words.length;

  const fScore = computeHeylighenFScore(text);
  const lexical = computeLexicalFormality(text);

  const alpha = Math.min(wordCount / 200, 0.7);
  return alpha * fScore + (1 - alpha) * lexical;
}
