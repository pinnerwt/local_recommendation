import '../../test-utils/setup.ts';
import { beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import { parseHTML } from 'linkedom';

const sendMessageMock = mock(async (_type: string, _data?: unknown): Promise<unknown> => {
  if (_type === 'scoreTopics') return 0;
  if (_type === 'getSettings') return { llm: { url: '', apiKey: '', model: '' }, breathingLightColor: '#3b82f6', breathingLightEnabled: true, showYellowBadges: false };
  return '[]';
});

mock.module('../../infra/messaging/rpc.ts', () => ({
  sendMessage: sendMessageMock,
}));

let intentLabelingModule: (typeof import('./index.ts'))['default'];

beforeAll(async () => {
  ({ default: intentLabelingModule } = await import('./index.ts'));
});

function createMainLinks(count: number, prefix = 'main'): string {
  return Array.from({ length: count }, (_, index) => {
    const id = index + 1;
    return `<a href="https://example.com/${prefix}-${id}">${prefix} ${id}</a>`;
  }).join('');
}

function createDocument(mainLinks: number, nonMainLinks = 0): Document {
  const html = `<!DOCTYPE html><html><body>
    <header>
      <a href="https://example.com/header-1">header 1</a>
      <a href="https://example.com/header-2">header 2</a>
    </header>
    <main id="content">${createMainLinks(mainLinks)}</main>
    <aside>${createMainLinks(nonMainLinks, 'aside')}</aside>
  </body></html>`;
  const { document, window } = parseHTML(html);
  globalThis.document = document as unknown as Document;
  globalThis.window = window as unknown as Window & typeof globalThis;
  return document as unknown as Document;
}

async function flushAsyncWork(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('intent-labeling mount/unmount', () => {
  beforeEach(() => {
    sendMessageMock.mockReset();
    sendMessageMock.mockImplementation(async (type: string) => {
      if (type === 'scoreTopics') return 0;
      if (type === 'getSettings') return { llm: { url: '', apiKey: '', model: '' }, breathingLightColor: '#3b82f6', breathingLightEnabled: true, showYellowBadges: false };
      return '[]';
    });
    createDocument(0, 0);
    intentLabelingModule.unmount();
  });

  it('mount() creates badges for above-threshold links after scoring', async () => {
    const document = createDocument(12, 3);
    sendMessageMock.mockImplementation(async (type: string) => {
      if (type === 'scoreTopics') return 0.7;
      if (type === 'getSettings') return { llm: { url: '', apiKey: '', model: '' }, breathingLightColor: '#3b82f6', breathingLightEnabled: true, showYellowBadges: false };
      return JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ url: `https://example.com/main-${i + 1}`, reason: 'Relevant' })));
    });

    intentLabelingModule.mount(document.body);
    await flushAsyncWork();

    const badges = document.querySelectorAll('[data-intent-badge="true"]');
    expect(badges).toHaveLength(12);
  });

  it('mount() does not inject badges on pages with 10 or fewer main-content links', () => {
    const document = createDocument(10, 20);

    intentLabelingModule.mount(document.body);

    expect(document.querySelectorAll('[data-intent-badge="true"]')).toHaveLength(0);
  });

  it('onProgress creates badges only for above-threshold scores', async () => {
    const document = createDocument(12, 0);
    const rawScores: Record<string, number> = {
      'main 1': 0.82,
      'main 2': 0.04,
      'main 3': -0.58,
    };
    const reasons = [
      { url: 'https://example.com/main-1', reason: 'Strong semantic relevance' },
      { url: 'https://example.com/main-2', reason: 'Partial topical overlap' },
      { url: 'https://example.com/main-3', reason: 'Weak relevance' },
    ];
    sendMessageMock.mockImplementation(async (type: string, data?: unknown) => {
      if (type === 'scoreTopics') {
        const topics = (data as { topics: string[] })?.topics ?? [];
        return rawScores[topics[0] ?? ''] ?? 0;
      }
      if (type === 'getSettings') return { llm: { url: '', apiKey: '', model: '' }, breathingLightColor: '#3b82f6', breathingLightEnabled: true, showYellowBadges: false };
      return JSON.stringify(reasons);
    });

    intentLabelingModule.mount(document.body);
    await flushAsyncWork();

    const badge1 = document.querySelector('a[href="https://example.com/main-1"] + [data-intent-badge="true"]') as HTMLElement | null;
    const badge2 = document.querySelector('a[href="https://example.com/main-2"] + [data-intent-badge="true"]') as HTMLElement | null;
    const badge3 = document.querySelector('a[href="https://example.com/main-3"] + [data-intent-badge="true"]') as HTMLElement | null;

    expect(badge1?.style.background).toBe('#22c55e');
    expect(badge2).toBeNull();
    expect(badge3).toBeNull();
  });

  it('badge tooltip shows qualitative relevance label and reason', async () => {
    const document = createDocument(11, 0);
    const reasons = [
      { url: 'https://example.com/main-1', reason: 'Matches active project tasks' },
    ];
    sendMessageMock.mockImplementation(async (type: string, data?: unknown) => {
      if (type === 'scoreTopics') {
        const topics = (data as { topics: string[] })?.topics ?? [];
        if (topics[0] === 'main 1') return 0.64;
        return 0;
      }
      if (type === 'getSettings') return { llm: { url: '', apiKey: '', model: '' }, breathingLightColor: '#3b82f6', breathingLightEnabled: true, showYellowBadges: false };
      return JSON.stringify(reasons);
    });

    intentLabelingModule.mount(document.body);
    await flushAsyncWork();

    const badge = document.querySelector('a[href="https://example.com/main-1"] + [data-intent-badge="true"]') as HTMLElement | null;
    expect(badge?.title).toBe('High relevance - Matches active project tasks');
  });

  it('unmount() removes all injected badges', async () => {
    const document = createDocument(12, 0);
    sendMessageMock.mockImplementation(async (type: string) => {
      if (type === 'scoreTopics') return 0.7;
      if (type === 'getSettings') return { llm: { url: '', apiKey: '', model: '' }, breathingLightColor: '#3b82f6', breathingLightEnabled: true, showYellowBadges: false };
      return JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ url: `https://example.com/main-${i + 1}`, reason: 'Relevant' })));
    });

    intentLabelingModule.mount(document.body);
    await flushAsyncWork();
    expect(document.querySelectorAll('[data-intent-badge="true"]').length).toBeGreaterThan(0);

    intentLabelingModule.unmount();
    expect(document.querySelectorAll('[data-intent-badge="true"]')).toHaveLength(0);
  });

  it('excludes non-main-content links from badge injection', async () => {
    const document = createDocument(11, 4);
    sendMessageMock.mockImplementation(async (type: string) => {
      if (type === 'scoreTopics') return 0.7;
      if (type === 'getSettings') return { llm: { url: '', apiKey: '', model: '' }, breathingLightColor: '#3b82f6', breathingLightEnabled: true, showYellowBadges: false };
      return JSON.stringify(Array.from({ length: 11 }, (_, i) => ({ url: `https://example.com/main-${i + 1}`, reason: 'Relevant' })));
    });

    intentLabelingModule.mount(document.body);
    await flushAsyncWork();

    const mainBadges = document.querySelectorAll('main [data-intent-badge="true"]');
    const asideBadges = document.querySelectorAll('aside [data-intent-badge="true"]');
    const headerBadges = document.querySelectorAll('header [data-intent-badge="true"]');

    expect(mainBadges).toHaveLength(11);
    expect(asideBadges).toHaveLength(0);
    expect(headerBadges).toHaveLength(0);
  });

  it('no badges injected before scoring completes', () => {
    const document = createDocument(12, 0);

    intentLabelingModule.mount(document.body);

    const badges = document.querySelectorAll('[data-intent-badge="true"]');
    expect(badges).toHaveLength(0);
  });

  it('only green badges when showYellowBadges is false', async () => {
    const document = createDocument(12, 0);
    const rawScores: Record<string, number> = {
      'main 1': 0.6,
      'main 2': 0.3,
      'main 3': -0.5,
    };
    sendMessageMock.mockImplementation(async (type: string, data?: unknown) => {
      if (type === 'scoreTopics') {
        const topics = (data as { topics: string[] })?.topics ?? [];
        return rawScores[topics[0] ?? ''] ?? 0;
      }
      if (type === 'getSettings') return { llm: { url: '', apiKey: '', model: '' }, breathingLightColor: '#3b82f6', breathingLightEnabled: true, showYellowBadges: false };
      return JSON.stringify([{ url: 'https://example.com/main-1', reason: 'Relevant' }]);
    });

    intentLabelingModule.mount(document.body);
    await flushAsyncWork();

    const allBadges = document.querySelectorAll('[data-intent-badge="true"]');
    expect(allBadges).toHaveLength(1);

    const greenBadge = document.querySelector('a[href="https://example.com/main-1"] + [data-intent-badge="true"]') as HTMLElement | null;
    expect(greenBadge?.style.background).toBe('#22c55e');
  });

  it('green and yellow badges when showYellowBadges is true', async () => {
    const document = createDocument(12, 0);
    const rawScores: Record<string, number> = {
      'main 1': 0.6,
      'main 2': 0.3,
      'main 3': -0.5,
    };
    sendMessageMock.mockImplementation(async (type: string, data?: unknown) => {
      if (type === 'scoreTopics') {
        const topics = (data as { topics: string[] })?.topics ?? [];
        return rawScores[topics[0] ?? ''] ?? 0;
      }
      if (type === 'getSettings') return { llm: { url: '', apiKey: '', model: '' }, breathingLightColor: '#3b82f6', breathingLightEnabled: true, showYellowBadges: true };
      return JSON.stringify([
        { url: 'https://example.com/main-1', reason: 'Relevant' },
        { url: 'https://example.com/main-2', reason: 'Somewhat relevant' },
      ]);
    });

    intentLabelingModule.mount(document.body);
    await flushAsyncWork();

    const allBadges = document.querySelectorAll('[data-intent-badge="true"]');
    expect(allBadges).toHaveLength(2);

    const greenBadge = document.querySelector('a[href="https://example.com/main-1"] + [data-intent-badge="true"]') as HTMLElement | null;
    const yellowBadge = document.querySelector('a[href="https://example.com/main-2"] + [data-intent-badge="true"]') as HTMLElement | null;
    expect(greenBadge?.style.background).toBe('#22c55e');
    expect(yellowBadge?.style.background).toBe('#eab308');
  });

  it('no badge for score below 0.2 regardless of settings', async () => {
    const document = createDocument(12, 0);
    sendMessageMock.mockImplementation(async (type: string) => {
      if (type === 'scoreTopics') return -0.1;
      if (type === 'getSettings') return { llm: { url: '', apiKey: '', model: '' }, breathingLightColor: '#3b82f6', breathingLightEnabled: true, showYellowBadges: true };
      return '[]';
    });

    intentLabelingModule.mount(document.body);
    await flushAsyncWork();

    const badges = document.querySelectorAll('[data-intent-badge="true"]');
    expect(badges).toHaveLength(0);
  });
});
