import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { parseHTML } from 'linkedom';
import {
  ToneProfiler,
  type ToneProfilerDeps,
} from './tone-profiler.ts';
import type { ToneProfile, EmotionScores } from '../../infra/tone/types.ts';
import {
  detectPlatform,
  detectCommentInputs,
} from './reply-detector.ts';
import {
  ReplyGenerator,
  type ReplyGeneratorDeps,
  type PlatformLimits,
} from './reply-generator.ts';

const sendMessageMock = mock(async () => 'Generated reply');
mock.module('../../infra/messaging/rpc.ts', () => ({
  sendMessage: sendMessageMock,
}));

function installDom(html: string, url: string): Document {
  const { window } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  Object.assign(globalThis, {
    window,
    document: window.document,
    Node: window.Node,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    HTMLTextAreaElement: window.HTMLTextAreaElement,
  });
  Object.defineProperty(window, 'location', {
    value: { href: url },
    configurable: true,
  });
  return window.document;
}

async function flushMicrotasks(turns = 4): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    await Promise.resolve();
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('ToneProfiler', () => {
  let classifyTone: ReturnType<typeof mock>;
  let buildProfile: ReturnType<typeof mock>;
  let loadProfile: ReturnType<typeof mock>;
  let saveProfile: ReturnType<typeof mock>;
  let deps: ToneProfilerDeps;
  let profiler: ToneProfiler;

  const joyEmotions: EmotionScores = { joy: 0.8, optimism: 0.6, neutral: 0.1 };
  const builtProfile: ToneProfile = {
    formality: 0.2,
    verbosity: 0.3,
    sentiment: 0.8,
    emotions: joyEmotions,
    dominantEmotions: [
      { label: 'joy', score: 0.8 },
      { label: 'optimism', score: 0.6 },
    ],
  };

  beforeEach(() => {
    classifyTone = mock(async (_text: string) => joyEmotions);
    buildProfile = mock((_emotions: EmotionScores, _text: string) => builtProfile);
    loadProfile = mock(async () => undefined as ToneProfile | undefined);
    saveProfile = mock(async (_profile: ToneProfile) => {});

    deps = { classifyTone, buildProfile, loadProfile, saveProfile };
    profiler = new ToneProfiler(deps);
  });

  it('creates new profile from classified texts when none exists', async () => {
    const result = await profiler.refresh(['Thanks for sharing']);

    expect(classifyTone).toHaveBeenCalledWith('Thanks for sharing');
    expect(buildProfile).toHaveBeenCalledTimes(1);
    expect(result).toEqual(builtProfile);
    expect(saveProfile).toHaveBeenCalledWith(builtProfile);
  });

  it('classifies each text individually and averages emotions', async () => {
    const emotions1: EmotionScores = { joy: 0.9, anger: 0.1 };
    const emotions2: EmotionScores = { joy: 0.3, anger: 0.7 };
    classifyTone.mockImplementation(async (text: string) =>
      text === 'text1' ? emotions1 : emotions2,
    );
    buildProfile.mockImplementation((emotions: EmotionScores) => ({
      formality: 0.5,
      verbosity: 0.5,
      sentiment: 0.5,
      emotions,
      dominantEmotions: [],
    }));

    const result = await profiler.refresh(['text1', 'text2']);

    expect(classifyTone).toHaveBeenCalledTimes(2);
    expect(result.emotions.joy).toBeCloseTo(0.6, 5);
    expect(result.emotions.anger).toBeCloseTo(0.4, 5);
  });

  it('merges incoming profile with existing by averaging emotions', async () => {
    const existingProfile: ToneProfile = {
      formality: 0.8,
      verbosity: 0.7,
      sentiment: 0.5,
      emotions: { joy: 0.2, anger: 0.8 },
      dominantEmotions: [{ label: 'anger', score: 0.8 }],
    };
    loadProfile = mock(async () => existingProfile);
    deps = { classifyTone, buildProfile, loadProfile, saveProfile };
    profiler = new ToneProfiler(deps);

    buildProfile.mockImplementation((emotions: EmotionScores) => ({
      formality: 0.2,
      verbosity: 0.3,
      sentiment: 0.8,
      emotions,
      dominantEmotions: [],
    }));

    const result = await profiler.refresh(['Great work!']);

    expect(result.emotions.joy).toBeCloseTo((0.2 + 0.8) / 2, 5);
    expect(result.emotions.anger).toBeCloseTo((0.8 + 0) / 2, 5);
    expect(result.formality).toBeCloseTo((0.8 + 0.2) / 2, 5);
    expect(result.verbosity).toBeCloseTo((0.7 + 0.3) / 2, 5);
    expect(result.sentiment).toBeCloseTo((0.5 + 0.8) / 2, 5);
  });

  it('returns existing profile if no new texts', async () => {
    const existing: ToneProfile = {
      formality: 0.5,
      verbosity: 0.5,
      sentiment: 0.2,
      emotions: { anger: 0.7 },
      dominantEmotions: [{ label: 'anger', score: 0.7 }],
    };
    loadProfile = mock(async () => existing);
    deps = { classifyTone, buildProfile, loadProfile, saveProfile };
    profiler = new ToneProfiler(deps);

    const result = await profiler.refresh([]);

    expect(result).toEqual(existing);
    expect(classifyTone).not.toHaveBeenCalled();
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it('returns default profile if no texts and no existing profile', async () => {
    const result = await profiler.refresh([]);

    expect(result.formality).toBe(0.5);
    expect(result.verbosity).toBe(0.5);
    expect(result.sentiment).toBe(0.469);
    expect(result.emotions).toBeDefined();
    expect(result.dominantEmotions).toEqual([]);
  });

  it('saves profile after analysis', async () => {
    await profiler.refresh(['Good catch']);

    expect(saveProfile).toHaveBeenCalledTimes(1);
  });
});

describe('reply-detector', () => {
  it('detects GitHub as platform from github.com URL', () => {
    expect(detectPlatform('https://github.com/openai/openai/issues/1')).toBe(
      'github',
    );
  });

  it('detects LinkedIn from linkedin.com URL', () => {
    expect(detectPlatform('https://www.linkedin.com/feed/')).toBe('linkedin');
  });

  it('returns null for unsupported platform', () => {
    expect(detectPlatform('https://example.com/post/1')).toBeNull();
  });

  it('detectCommentInputs returns array of detected inputs for known platforms', () => {
    const githubInputs = detectCommentInputs(
      'https://github.com/openai/openai/pull/10',
    );
    const linkedinInputs = detectCommentInputs('https://linkedin.com/feed/');

    expect(githubInputs.length).toBeGreaterThan(0);
    expect(linkedinInputs.length).toBeGreaterThan(0);
    expect(githubInputs[0]?.platform).toBe('github');
    expect(linkedinInputs[0]?.platform).toBe('linkedin');
  });

  it('returns empty array for unknown platform', () => {
    expect(detectCommentInputs('https://unknown.social/app')).toEqual([]);
  });
});

describe('ReplyGenerator', () => {
  let llmGenerateReply: ReturnType<typeof mock>;
  let deps: ReplyGeneratorDeps;
  let limits: PlatformLimits;
  let generator: ReplyGenerator;

  const toneProfile: ToneProfile = {
    formality: 0.2,
    verbosity: 0.3,
    sentiment: 0.8,
    emotions: { joy: 0.8, optimism: 0.6 },
    dominantEmotions: [
      { label: 'joy', score: 0.8 },
      { label: 'optimism', score: 0.6 },
    ],
  };

  beforeEach(() => {
    llmGenerateReply = mock(async () => 'That sounds awesome, thanks for sharing!');
    deps = { llmGenerateReply };
    limits = { twitter: 280, github: 65_536 };
    generator = new ReplyGenerator(deps, limits);
  });

  it('generates reply using LLM with thread context and tone profile', async () => {
    const threadContext = 'Ship this by Friday?';

    const reply = await generator.generate({
      threadContext,
      toneProfile,
      platform: 'github',
    });

    expect(reply).toBe('That sounds awesome, thanks for sharing!');
    expect(llmGenerateReply).toHaveBeenCalledWith({
      threadContext,
      toneProfile,
      platform: 'github',
      maxLength: 65_536,
    });
  });

  it('passes platform-specific max length to LLM', async () => {
    await generator.generate({
      threadContext: 'What do you think?',
      toneProfile,
      platform: 'twitter',
    });

    expect(llmGenerateReply).toHaveBeenCalledWith({
      threadContext: 'What do you think?',
      toneProfile,
      platform: 'twitter',
      maxLength: 280,
    });
  });

  it('generated reply respects max length (truncated if needed)', async () => {
    llmGenerateReply = mock(async () => 'x'.repeat(400));
    generator = new ReplyGenerator({ llmGenerateReply }, { twitter: 280 });

    const reply = await generator.generate({
      threadContext: 'Long thread context',
      toneProfile,
      platform: 'twitter',
    });

    expect(reply.length).toBe(280);
  });

  it('regenerate calls LLM again with same params', async () => {
    const params = {
      threadContext: 'Need a follow-up',
      toneProfile,
      platform: 'github',
    } as const;

    await generator.generate(params);
    await generator.regenerate(params);

    expect(llmGenerateReply).toHaveBeenCalledTimes(2);
    expect(llmGenerateReply.mock.calls[0]?.[0]).toEqual({
      ...params,
      maxLength: 65_536,
    });
    expect(llmGenerateReply.mock.calls[1]?.[0]).toEqual({
      ...params,
      maxLength: 65_536,
    });
  });

  it('returns empty string if LLM fails', async () => {
    llmGenerateReply = mock(async () => {
      throw new Error('provider unavailable');
    });
    generator = new ReplyGenerator({ llmGenerateReply }, { github: 5000 });

    const reply = await generator.generate({
      threadContext: 'Any updates?',
      toneProfile,
      platform: 'github',
    });

    expect(reply).toBe('');
  });
});

describe('auto-interactions module wiring', () => {
  let autoInteractionsModule: (typeof import('./index.ts'))['default'];
  let extractThreadContext: typeof import('./index.ts').extractThreadContext;
  let findCommentInput: typeof import('./index.ts').findCommentInput;

  beforeEach(async () => {
    sendMessageMock.mockReset();
    sendMessageMock.mockResolvedValue('Generated reply');

    const module = await import('./index.ts');
    autoInteractionsModule = module.default;
    extractThreadContext = module.extractThreadContext;
    findCommentInput = module.findCommentInput;
    autoInteractionsModule.unmount();
  });

  it('activates on supported social platform domains', () => {
    expect(
      autoInteractionsModule.shouldActivate(
        'https://github.com/openai/openai/discussions',
        {
          url: 'https://github.com/openai/openai/discussions',
          domain: 'github.com',
        },
      ),
    ).toBe(true);

    expect(
      autoInteractionsModule.shouldActivate('https://linkedin.com/feed/', {
        url: 'https://linkedin.com/feed/',
        domain: 'linkedin.com',
      }),
    ).toBe(true);
  });

  it('does not activate on unsupported or invalid urls', () => {
    expect(
      autoInteractionsModule.shouldActivate('https://example.com/post', {
        url: 'https://example.com/post',
        domain: 'example.com',
      }),
    ).toBe(false);

    expect(
      autoInteractionsModule.shouldActivate('not-a-url', {
        url: 'not-a-url',
        domain: 'invalid',
      }),
    ).toBe(false);
  });

  it('extractThreadContext returns concatenated GitHub comment text', () => {
    installDom(
      `<div class="timeline-comment"><div class="comment-body">First note</div></div>
       <div class="timeline-comment"><div class="comment-body">Second note</div></div>`,
      'https://github.com/openai/openai/pull/1',
    );

    const context = extractThreadContext('github.com');

    expect(context).toBe('First note\n\nSecond note');
  });

  it('extractThreadContext returns LinkedIn feed description text', () => {
    installDom(
      `<article class="feed-shared-update-v2__description">LinkedIn text one</article>
       <article class="feed-shared-update-v2__description">LinkedIn text two</article>`,
      'https://www.linkedin.com/feed/',
    );

    const context = extractThreadContext('linkedin.com');

    expect(context).toBe('LinkedIn text one\n\nLinkedIn text two');
  });

  it('findCommentInput returns matching input element', () => {
    installDom(
      '<textarea name="comment[body]"></textarea>',
      'https://github.com/openai/openai/issues/5',
    );

    const input = findCommentInput('textarea[name="comment[body]"]');

    expect(input).toBeInstanceOf(HTMLTextAreaElement);
  });

  it('click handler refreshes profile, generates reply, and inserts into input', async () => {
    installDom(
      `
      <div id="container"></div>
      <div class="timeline-comment"><div class="comment-body">Need update</div></div>
      <textarea name="comment[body]"></textarea>
      `,
      'https://github.com/openai/openai/issues/10',
    );

    const refreshSpy = mock(async () => ({
      formality: 0.5,
      verbosity: 0.5,
      sentiment: 0.469,
      emotions: {},
      dominantEmotions: [],
    }));
    const generateSpy = mock(async () => 'Drafted from click');

    const originalRefresh = ToneProfiler.prototype.refresh;
    const originalGenerate = ReplyGenerator.prototype.generate;
    ToneProfiler.prototype.refresh = refreshSpy;
    ReplyGenerator.prototype.generate = generateSpy;

    try {
      const container = document.getElementById('container') as HTMLDivElement;
      autoInteractionsModule.mount(container);

      const button = container.querySelector('button') as HTMLButtonElement;
      button.click();
      await flushMicrotasks();

      const input = document.querySelector(
        'textarea[name="comment[body]"]',
      ) as HTMLTextAreaElement;
      expect(refreshSpy).toHaveBeenCalledWith([]);
      expect(generateSpy).toHaveBeenCalledTimes(1);
      expect(input.value).toBe('Drafted from click');
    } finally {
      ToneProfiler.prototype.refresh = originalRefresh;
      ReplyGenerator.prototype.generate = originalGenerate;
    }
  });

  it('reply prompt uses directive text, not raw numeric values', async () => {
    installDom(
      `
      <div id="container"></div>
      <div class="timeline-comment"><div class="comment-body">Thread context</div></div>
      <textarea name="comment[body]"></textarea>
      `,
      'https://github.com/openai/openai/issues/42',
    );

    sendMessageMock.mockImplementation(
      (async (type: string) => {
        if (type === 'loadToneProfile') return null;
        if (type === 'saveToneProfile') return undefined;
        if (type === 'requestCompletion') return 'Directive reply';
        return undefined;
      }) as typeof sendMessageMock,
    );

    const container = document.getElementById('container') as HTMLDivElement;
    autoInteractionsModule.mount(container);

    const button = container.querySelector('button') as HTMLButtonElement;
    button.click();
    await flushMicrotasks();

    const calls = sendMessageMock.mock.calls as unknown as unknown[][];
    const completionCall = calls.find(
      (call) => call[0] === 'requestCompletion',
    );
    expect(completionCall).toBeDefined();

    const args = completionCall![1] as { messages: Array<{ role: string; content: string }> };
    const systemContent = args.messages[0]!.content;

    expect(systemContent).toMatch(/tone/i);
    expect(systemContent).not.toMatch(/formality=\d/);
    expect(systemContent).not.toMatch(/sentiment=\d/);
    expect(systemContent).not.toMatch(/verbosity=\d/);
  });

  it('click handler does not insert when generate fails', async () => {
    installDom(
      `
      <div id="container"></div>
      <textarea name="comment[body]">existing text</textarea>
      `,
      'https://github.com/openai/openai/issues/11',
    );

    const originalGenerate = ReplyGenerator.prototype.generate;
    ReplyGenerator.prototype.generate = mock(async () => '');

    try {
      const container = document.getElementById('container') as HTMLDivElement;
      autoInteractionsModule.mount(container);

      const button = container.querySelector('button') as HTMLButtonElement;
      button.click();
      await flushMicrotasks();

      const input = document.querySelector(
        'textarea[name="comment[body]"]',
      ) as HTMLTextAreaElement;
      expect(input.value).toBe('existing text');
    } finally {
      ReplyGenerator.prototype.generate = originalGenerate;
    }
  });
});
