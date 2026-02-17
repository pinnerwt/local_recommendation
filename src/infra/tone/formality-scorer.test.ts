import { describe, it, expect } from 'bun:test';
import Tagger from 'wink-pos-tagger';
import {
  computeHeylighenFScore,
  computeLexicalFormality,
  computeFormality,
} from './formality-scorer.ts';

describe('wink-pos-tagger CJS→ESM spike', () => {
  it('imports and POS-tags a sentence with Penn Treebank tags', () => {
    const tagger = new Tagger();
    const tokens = tagger.tagSentence('The quick brown fox jumps over the lazy dog.');

    expect(tokens.length).toBeGreaterThan(0);

    const posTokens = tokens.filter(
      (t) => t.pos && t.tag !== 'punctuation',
    );
    expect(posTokens.length).toBeGreaterThan(0);

    const posSet = new Set(posTokens.map((t) => t.pos));
    const hasPennTags = [...posSet].some((pos) => /^(DT|JJ|NN|VB|IN|RB|PRP|UH)/.test(pos));
    expect(hasPennTags).toBe(true);
  });
});

describe('computeHeylighenFScore', () => {
  it('formal academic text returns > 0.55', () => {
    const text =
      'The comprehensive analysis of economic indicators demonstrates significant correlation between monetary policy and inflation rates.';
    expect(computeHeylighenFScore(text)).toBeGreaterThan(0.55);
  });

  it('casual text returns < 0.5', () => {
    const text = "hey I just wanted to say you're awesome lol";
    expect(computeHeylighenFScore(text)).toBeLessThan(0.5);
  });
});

describe('computeLexicalFormality', () => {
  it('text with contractions returns < 0.3', () => {
    const text = "I can't believe they didn't come! That's so unfair";
    expect(computeLexicalFormality(text)).toBeLessThan(0.3);
  });

  it('formal text returns > 0.7', () => {
    const text =
      'The institution has established comprehensive policies regarding employee conduct.';
    expect(computeLexicalFormality(text)).toBeGreaterThan(0.7);
  });
});

describe('computeFormality', () => {
  it('formal academic text returns > 0.6', () => {
    const text =
      'The comprehensive analysis of economic indicators demonstrates significant correlation between monetary policy and inflation rates.';
    expect(computeFormality(text)).toBeGreaterThan(0.6);
  });

  it('casual social text returns < 0.3', () => {
    const text = "hey lol omg I can't believe it!!!";
    expect(computeFormality(text)).toBeLessThan(0.3);
  });

  it('empty string returns 0.5', () => {
    expect(computeFormality('')).toBe(0.5);
  });

  it('short casual text is lexical-dominated', () => {
    expect(computeFormality('hey lol!!!')).toBeLessThan(0.3);
  });

  it('long text is F-score-dominated', () => {
    const formal = Array(40).fill(
      'The institution establishes policy.',
    ).join(' ');
    const result = computeFormality(formal);
    expect(result).toBeGreaterThan(0.5);
  });
});
