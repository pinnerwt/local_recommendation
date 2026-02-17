import { describe, it, expect } from 'bun:test';
import {
  formalityDirective,
  sentimentDirective,
  verbosityDirective,
} from './prompt-directives.ts';

describe('formalityDirective', () => {
  it('low score returns casual directive', () => {
    const d = formalityDirective(0.2);
    expect(d.toLowerCase()).toContain('casual');
    expect(d.length).toBeGreaterThan(30);
  });

  it('mid score returns balanced directive', () => {
    const d = formalityDirective(0.5);
    expect(d.toLowerCase()).toContain('balanced');
    expect(d.length).toBeGreaterThan(30);
  });

  it('high score returns formal directive', () => {
    const d = formalityDirective(0.8);
    expect(d.toLowerCase()).toContain('formal');
    expect(d.length).toBeGreaterThan(30);
  });

  it('boundary 0.4 returns balanced', () => {
    expect(formalityDirective(0.4).toLowerCase()).toContain('balanced');
  });

  it('boundary 0.7 returns formal', () => {
    expect(formalityDirective(0.7).toLowerCase()).toContain('formal');
  });

  it('boundary 0.39 returns casual', () => {
    expect(formalityDirective(0.39).toLowerCase()).toContain('casual');
  });
});

describe('sentimentDirective', () => {
  it('low score returns critical directive', () => {
    const d = sentimentDirective(0.1);
    expect(d.toLowerCase()).toContain('critical');
    expect(d.length).toBeGreaterThan(30);
  });

  it('mid score returns neutral directive', () => {
    const d = sentimentDirective(0.5);
    expect(d.toLowerCase()).toContain('neutral');
    expect(d.length).toBeGreaterThan(30);
  });

  it('high score returns warm directive', () => {
    const d = sentimentDirective(0.8);
    expect(d.toLowerCase()).toContain('warm');
    expect(d.length).toBeGreaterThan(30);
  });

  it('boundary 0.35 returns neutral', () => {
    expect(sentimentDirective(0.35).toLowerCase()).toContain('neutral');
  });

  it('boundary 0.65 returns warm', () => {
    expect(sentimentDirective(0.65).toLowerCase()).toContain('warm');
  });
});

describe('verbosityDirective', () => {
  it('low score returns concise directive', () => {
    const d = verbosityDirective(0.1);
    expect(d.toLowerCase()).toContain('concise');
    expect(d.length).toBeGreaterThan(30);
  });

  it('mid score returns moderate directive', () => {
    const d = verbosityDirective(0.4);
    expect(d.toLowerCase()).toContain('moderate');
    expect(d.length).toBeGreaterThan(30);
  });

  it('high score returns detailed directive', () => {
    const d = verbosityDirective(0.8);
    expect(d.toLowerCase()).toContain('detailed');
    expect(d.length).toBeGreaterThan(30);
  });

  it('boundary 0.3 returns moderate', () => {
    expect(verbosityDirective(0.3).toLowerCase()).toContain('moderate');
  });

  it('boundary 0.6 returns detailed', () => {
    expect(verbosityDirective(0.6).toLowerCase()).toContain('detailed');
  });
});
