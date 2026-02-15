import { describe, it, expect, beforeEach, mock } from 'bun:test';
import '../../test-utils/setup.ts';
import {
  MarkdownConverter,
  type ConverterOptions,
} from './markdown-converter.ts';
import {
  semanticTruncate,
  type TruncateOptions,
} from './truncator.ts';
import { computeReadabilityScore } from './readability.ts';
import {
  ExtractionPlanInterpreter,
  type InterpretResult,
} from './interpreter.ts';
import {
  ExtractionPlanGenerator,
  type PlanGeneratorDeps,
} from './plan-generator.ts';
import type { ExtractionPlan } from '../messaging/contracts.ts';

describe('MarkdownConverter', () => {
  let converter: MarkdownConverter;

  beforeEach(() => {
    converter = new MarkdownConverter();
  });

  it('converts basic HTML to Markdown preserving headings and paragraphs', () => {
    const html = '<h1>Title</h1><p>Hello world.</p>';
    const md = converter.convert(html);
    expect(md).toContain('# Title');
    expect(md).toContain('Hello world.');
  });

  it('preserves lists', () => {
    const html = '<ul><li>One</li><li>Two</li></ul>';
    const md = converter.convert(html);
    expect(md).toContain('*   One');
    expect(md).toContain('*   Two');
  });

  it('preserves links', () => {
    const html = '<a href="https://example.com">Example</a>';
    const md = converter.convert(html);
    expect(md).toContain('[Example](https://example.com)');
  });

  it('strips script elements', () => {
    const html = '<p>Content</p><script>alert("xss")</script>';
    const md = converter.convert(html);
    expect(md).toContain('Content');
    expect(md).not.toContain('alert');
    expect(md).not.toContain('script');
  });

  it('strips style elements', () => {
    const html = '<style>.x { color: red; }</style><p>Content</p>';
    const md = converter.convert(html);
    expect(md).toContain('Content');
    expect(md).not.toContain('color');
  });

  it('strips nav, footer, and header elements', () => {
    const html = '<nav>Nav</nav><header>Head</header><p>Body</p><footer>Foot</footer>';
    const md = converter.convert(html);
    expect(md).toContain('Body');
    expect(md).not.toContain('Nav');
    expect(md).not.toContain('Foot');
    expect(md).not.toContain('Head');
  });

  it('preserves inline code', () => {
    const html = '<p>Use <code>const x = 1</code> for that.</p>';
    const md = converter.convert(html);
    expect(md).toContain('`const x = 1`');
  });

  it('preserves fenced code blocks', () => {
    const html = '<pre><code>function hello() {\n  return "world";\n}</code></pre>';
    const md = converter.convert(html);
    expect(md).toContain('```');
    expect(md).toContain('function hello()');
  });
});

describe('semanticTruncate', () => {
  it('returns content unchanged when within token budget', () => {
    const md = '# Title\n\nShort paragraph.';
    const result = semanticTruncate(md, { maxTokens: 1000 });
    expect(result).toBe(md);
  });

  it('truncates at paragraph boundary', () => {
    const paragraphs = Array.from({ length: 50 }, (_, i) =>
      `Paragraph ${i + 1} with some content to consume tokens.`,
    ).join('\n\n');
    const md = `# Title\n\n${paragraphs}`;
    const result = semanticTruncate(md, { maxTokens: 50 });
    expect(result).toContain('# Title');
    expect(result).toContain('[truncated]');
    expect(result.split('\n\n').length).toBeLessThan(52);
  });

  it('appends [truncated] marker when content is cut', () => {
    const long = Array.from({ length: 100 }, () => 'Word '.repeat(20)).join('\n\n');
    const result = semanticTruncate(long, { maxTokens: 50 });
    expect(result.endsWith('[truncated]')).toBe(true);
  });

  it('does not append [truncated] when content fits', () => {
    const short = '# Title\n\nShort.';
    const result = semanticTruncate(short, { maxTokens: 1000 });
    expect(result).not.toContain('[truncated]');
  });

  it('prioritizes headings and first paragraphs', () => {
    const md = [
      '# Section One',
      '',
      'First paragraph of section one.',
      '',
      'Second paragraph of section one that is longer and less important.',
      '',
      '# Section Two',
      '',
      'First paragraph of section two.',
      '',
      'Second paragraph of section two that is also long and less important.',
    ].join('\n');

    const result = semanticTruncate(md, { maxTokens: 40 });
    expect(result).toContain('# Section One');
    expect(result).toContain('First paragraph of section one.');
    expect(result).toContain('# Section Two');
  });

  it('uses default maxTokens of 4000 when not specified', () => {
    const short = 'Short content.';
    const result = semanticTruncate(short);
    expect(result).toBe(short);
  });
});

describe('computeReadabilityScore', () => {
  it('scores a well-structured article above 70', () => {
    const article = [
      '<article>',
      '<h1>Understanding TypeScript Generics</h1>',
      '<p>TypeScript generics provide a way to create reusable components. They allow you to write functions and classes that work with multiple types while maintaining type safety.</p>',
      '<h2>Basic Example</h2>',
      '<p>Consider a simple identity function that returns whatever is passed to it. Without generics, you would need to use the any type or create specific functions for each type.</p>',
      '<p>With generics, you can capture the type the user provides, ensuring the return type matches the input type. This is incredibly powerful for building libraries and frameworks.</p>',
      '<h2>Advanced Patterns</h2>',
      '<p>Generic constraints allow you to limit the types that can be used with your generic functions. Using the extends keyword, you can ensure that a type parameter has certain properties.</p>',
      '</article>',
    ].join('\n');
    const score = computeReadabilityScore(article);
    expect(score).toBeGreaterThan(70);
  });

  it('scores a navigation-heavy page below 30', () => {
    const navHeavy = [
      '<nav><a href="/">Home</a><a href="/about">About</a><a href="/contact">Contact</a></nav>',
      '<div class="sidebar"><a href="/1">Link</a><a href="/2">Link</a><a href="/3">Link</a></div>',
      '<footer><a href="/privacy">Privacy</a><a href="/terms">Terms</a></footer>',
      '<p>x</p>',
    ].join('\n');
    const score = computeReadabilityScore(navHeavy);
    expect(score).toBeLessThan(30);
  });

  it('returns a score between 0 and 100', () => {
    const html = '<p>Some content</p>';
    const score = computeReadabilityScore(html);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  it('gives higher scores to content with more paragraphs and headings', () => {
    const rich = '<h1>Title</h1><p>Paragraph one with substantial content here.</p><h2>Sub</h2><p>Paragraph two with more details.</p>';
    const sparse = '<div><span>tiny</span></div>';
    expect(computeReadabilityScore(rich)).toBeGreaterThan(computeReadabilityScore(sparse));
  });
});

describe('ExtractionPlanInterpreter', () => {
  let interpreter: ExtractionPlanInterpreter;

  beforeEach(() => {
    interpreter = new ExtractionPlanInterpreter();
  });

  it('extracts data using CSS selectors from plan', () => {
    const html = '<div><h1 class="title">Hello World</h1><span class="score">42 points</span></div>';
    const plan: ExtractionPlan = {
      version: 1,
      domain: 'example.com',
      selectors: { title: '.title', score: '.score' },
      transforms: [{ field: 'score', op: 'extractNumber' }],
      contentSelector: 'div',
      stripSelectors: [],
      primaryLinkSelector: 'a',
    };

    const result = interpreter.execute(html, plan);
    expect(result.success).toBe(true);
    expect(result.data?.title).toBe('Hello World');
    expect(result.data?.score).toBe(42);
  });

  it('applies extractText transform', () => {
    const html = '<div><span class="name">  John Doe  </span></div>';
    const plan: ExtractionPlan = {
      version: 1,
      domain: 'example.com',
      selectors: { name: '.name' },
      transforms: [{ field: 'name', op: 'extractText' }],
      contentSelector: 'div',
      stripSelectors: [],
      primaryLinkSelector: 'a',
    };

    const result = interpreter.execute(html, plan);
    expect(result.data?.name).toBe('John Doe');
  });

  it('applies trim transform', () => {
    const html = '<div><p class="desc">  spaced out  </p></div>';
    const plan: ExtractionPlan = {
      version: 1,
      domain: 'example.com',
      selectors: { desc: '.desc' },
      transforms: [{ field: 'desc', op: 'trim' }],
      contentSelector: 'div',
      stripSelectors: [],
      primaryLinkSelector: 'a',
    };

    const result = interpreter.execute(html, plan);
    expect(result.data?.desc).toBe('spaced out');
  });

  it('removes elements matching stripSelectors', () => {
    const html = '<div><p class="content">Main</p><div class="ads">Ad</div></div>';
    const plan: ExtractionPlan = {
      version: 1,
      domain: 'example.com',
      selectors: {},
      transforms: [],
      contentSelector: 'div',
      stripSelectors: ['.ads'],
      primaryLinkSelector: 'a',
    };

    const result = interpreter.execute(html, plan);
    expect(result.success).toBe(true);
    expect(result.content).not.toContain('Ad');
    expect(result.content).toContain('Main');
  });

  it('falls back on plan failure (selectors match nothing)', () => {
    const html = '<div><p>Just a paragraph</p></div>';
    const plan: ExtractionPlan = {
      version: 1,
      domain: 'example.com',
      selectors: { title: '.nonexistent', score: '.also-missing' },
      transforms: [],
      contentSelector: '.missing-content',
      stripSelectors: [],
      primaryLinkSelector: 'a',
    };

    const result = interpreter.execute(html, plan);
    expect(result.success).toBe(false);
    expect(result.fallbackUsed).toBe(true);
    expect(result.content).toContain('Just a paragraph');
  });
});

describe('ExtractionPlanGenerator', () => {
  let generator: ExtractionPlanGenerator;
  let mockLlmCall: ReturnType<typeof mock>;
  let mockCacheGet: ReturnType<typeof mock>;
  let mockCachePut: ReturnType<typeof mock>;

  const validPlan: ExtractionPlan = {
    version: 1,
    domain: 'news.ycombinator.com',
    selectors: { title: '.titleline > a', score: '.score' },
    transforms: [{ field: 'score', op: 'extractNumber' }],
    contentSelector: '.comment-tree',
    stripSelectors: ['.reply-link'],
    primaryLinkSelector: '.titleline > a',
  };

  beforeEach(() => {
    mockLlmCall = mock(async () => JSON.stringify(validPlan));
    mockCacheGet = mock(async (_domain: string) => undefined as ExtractionPlan | undefined);
    mockCachePut = mock(async (_domain: string, _plan: ExtractionPlan) => {});

    const deps: PlanGeneratorDeps = {
      llmCall: mockLlmCall,
      cacheGet: mockCacheGet,
      cachePut: mockCachePut,
    };
    generator = new ExtractionPlanGenerator(deps);
  });

  it('generates a plan via LLM and returns it', async () => {
    const plan = await generator.generate('news.ycombinator.com', '<html><body>...</body></html>');
    expect(plan).toEqual(validPlan);
    expect(mockLlmCall).toHaveBeenCalledTimes(1);
  });

  it('caches generated plan by domain', async () => {
    await generator.generate('news.ycombinator.com', '<html>...</html>');
    expect(mockCachePut).toHaveBeenCalledTimes(1);
    const args = mockCachePut.mock.calls[0];
    expect(args?.[0]).toBe('news.ycombinator.com');
    expect(args?.[1]).toEqual(validPlan);
  });

  it('returns cached plan without calling LLM', async () => {
    mockCacheGet = mock(async () => validPlan);
    const deps: PlanGeneratorDeps = {
      llmCall: mockLlmCall,
      cacheGet: mockCacheGet,
      cachePut: mockCachePut,
    };
    generator = new ExtractionPlanGenerator(deps);

    const plan = await generator.generate('news.ycombinator.com', '<html>...</html>');
    expect(plan).toEqual(validPlan);
    expect(mockLlmCall).not.toHaveBeenCalled();
  });

  it('validates plan schema and rejects invalid response', async () => {
    mockLlmCall = mock(async () => JSON.stringify({ bad: 'data' }));
    const deps: PlanGeneratorDeps = {
      llmCall: mockLlmCall,
      cacheGet: mockCacheGet,
      cachePut: mockCachePut,
    };
    generator = new ExtractionPlanGenerator(deps);

    await expect(generator.generate('example.com', '<html>...</html>')).rejects.toThrow('Invalid extraction plan');
  });

  it('rejects plan missing primaryLinkSelector', async () => {
    const planWithout = {
      version: 1,
      domain: 'example.com',
      selectors: { title: 'h1' },
      transforms: [],
      contentSelector: 'article',
      stripSelectors: [],
    };
    mockLlmCall = mock(async () => JSON.stringify(planWithout));
    const deps: PlanGeneratorDeps = {
      llmCall: mockLlmCall,
      cacheGet: mockCacheGet,
      cachePut: mockCachePut,
    };
    generator = new ExtractionPlanGenerator(deps);

    await expect(generator.generate('example.com', '<html>...</html>')).rejects.toThrow('primaryLinkSelector');
  });

  it('rejects plan with empty primaryLinkSelector', async () => {
    const planEmpty = {
      version: 1,
      domain: 'example.com',
      selectors: { title: 'h1' },
      transforms: [],
      contentSelector: 'article',
      stripSelectors: [],
      primaryLinkSelector: '  ',
    };
    mockLlmCall = mock(async () => JSON.stringify(planEmpty));
    const deps: PlanGeneratorDeps = {
      llmCall: mockLlmCall,
      cacheGet: mockCacheGet,
      cachePut: mockCachePut,
    };
    generator = new ExtractionPlanGenerator(deps);

    await expect(generator.generate('example.com', '<html>...</html>')).rejects.toThrow('primaryLinkSelector');
  });

  it('prompt includes primaryLinkSelector in schema description', async () => {
    await generator.generate('news.ycombinator.com', '<html><body>test</body></html>');
    const promptArg = mockLlmCall.mock.calls[0]?.[0] as string;
    expect(promptArg).toContain('primaryLinkSelector');
    expect(promptArg).toContain('primary content links');
    expect(promptArg).toContain('Do NOT target navigation');
  });

  it('prompt includes CSS selector format constraint with examples', async () => {
    await generator.generate('example.com', '<html><body>test</body></html>');
    const promptArg = mockLlmCall.mock.calls[0]?.[0] as string;
    expect(promptArg).toContain('valid CSS selectors');
    expect(promptArg).toContain('#id');
    expect(promptArg).toContain('.class');
    expect(promptArg).toContain('.parent > .child');
  });

  it('prompt includes explicit prohibition of HTML elements', async () => {
    await generator.generate('example.com', '<html><body>test</body></html>');
    const promptArg = mockLlmCall.mock.calls[0]?.[0] as string;
    expect(promptArg).toContain('Do NOT output raw HTML elements or tags');
  });

  it('prompt includes few-shot example with CSS selectors', async () => {
    await generator.generate('example.com', '<html><body>test</body></html>');
    const promptArg = mockLlmCall.mock.calls[0]?.[0] as string;
    expect(promptArg).toContain('shop.example.com');
    expect(promptArg).toContain('.product-card .name');
    expect(promptArg).toContain('#catalog');
  });

  it('prompt includes strengthened primaryLinkSelector instruction with CSS examples', async () => {
    await generator.generate('example.com', '<html><body>test</body></html>');
    const promptArg = mockLlmCall.mock.calls[0]?.[0] as string;
    expect(promptArg).toContain('.titleline > a');
    expect(promptArg).not.toContain('The selector should match <a> elements directly');
  });

  it('handles LLM returning non-JSON gracefully', async () => {
    mockLlmCall = mock(async () => 'This is not JSON at all');
    const deps: PlanGeneratorDeps = {
      llmCall: mockLlmCall,
      cacheGet: mockCacheGet,
      cachePut: mockCachePut,
    };
    generator = new ExtractionPlanGenerator(deps);

    await expect(generator.generate('example.com', '<html>...</html>')).rejects.toThrow();
  });

  it('rejects plan with HTML tag in primaryLinkSelector', async () => {
    const planWithHtml = { ...validPlan, primaryLinkSelector: '<a href="https://example.com">' };
    mockLlmCall = mock(async () => JSON.stringify(planWithHtml));
    const deps: PlanGeneratorDeps = {
      llmCall: mockLlmCall,
      cacheGet: mockCacheGet,
      cachePut: mockCachePut,
    };
    generator = new ExtractionPlanGenerator(deps);
    await expect(generator.generate('example.com', '<html>...</html>')).rejects.toThrow('HTML markup');
  });

  it('rejects plan with HTML tag in contentSelector', async () => {
    const planWithHtml = { ...validPlan, contentSelector: '<table id="hnmain">' };
    mockLlmCall = mock(async () => JSON.stringify(planWithHtml));
    const deps: PlanGeneratorDeps = {
      llmCall: mockLlmCall,
      cacheGet: mockCacheGet,
      cachePut: mockCachePut,
    };
    generator = new ExtractionPlanGenerator(deps);
    await expect(generator.generate('example.com', '<html>...</html>')).rejects.toThrow('HTML markup');
  });

  it('rejects plan with HTML tag in stripSelectors', async () => {
    const planWithHtml = { ...validPlan, stripSelectors: ['<table>'] };
    mockLlmCall = mock(async () => JSON.stringify(planWithHtml));
    const deps: PlanGeneratorDeps = {
      llmCall: mockLlmCall,
      cacheGet: mockCacheGet,
      cachePut: mockCachePut,
    };
    generator = new ExtractionPlanGenerator(deps);
    await expect(generator.generate('example.com', '<html>...</html>')).rejects.toThrow('HTML markup');
  });

  it('rejects plan with HTML tag in selectors Record values', async () => {
    const planWithHtml = { ...validPlan, selectors: { title: '<h1 class="title">' } };
    mockLlmCall = mock(async () => JSON.stringify(planWithHtml));
    const deps: PlanGeneratorDeps = {
      llmCall: mockLlmCall,
      cacheGet: mockCacheGet,
      cachePut: mockCachePut,
    };
    generator = new ExtractionPlanGenerator(deps);
    await expect(generator.generate('example.com', '<html>...</html>')).rejects.toThrow('HTML markup');
  });

  it('accepts valid CSS selectors in all fields', async () => {
    const planWithValidSelectors: ExtractionPlan = {
      version: 1,
      domain: 'example.com',
      selectors: { title: '.titleline > a', score: '#score' },
      transforms: [],
      contentSelector: 'table#hnmain',
      stripSelectors: ['.nav', 'footer', 'a[href="/"]'],
      primaryLinkSelector: '.parent > .child',
    };
    mockLlmCall = mock(async () => JSON.stringify(planWithValidSelectors));
    const deps: PlanGeneratorDeps = {
      llmCall: mockLlmCall,
      cacheGet: mockCacheGet,
      cachePut: mockCachePut,
    };
    generator = new ExtractionPlanGenerator(deps);
    const plan = await generator.generate('example.com', '<html>...</html>');
    expect(plan).toEqual(planWithValidSelectors);
  });
});
