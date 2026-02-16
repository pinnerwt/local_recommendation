import '../../test-utils/setup.ts';
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { parseHTML } from 'linkedom';

const FOCUS_KEYWORDS = new Set(['focus', 'planning', 'deep', 'work']);

const sendMessageStub = mock(
  async (type: string, payload?: unknown): Promise<unknown> => {
    if (type === 'scoreTopics') {
      const topics = (payload as { topics: string[] })?.topics ?? [];
      const text = topics.join(' ').toLowerCase();
      const matchCount = [...FOCUS_KEYWORDS].filter((k) => text.includes(k)).length;
      // Return raw score in [-1, 1].  High overlap with focus keywords → high score.
      return matchCount >= 2 ? 0.8 : -0.8;
    }
    return undefined;
  },
);

mock.module('../../infra/messaging/rpc.ts', () => ({
  sendMessage: sendMessageStub,
}));

function installDom(html: string): Document {
  const { window } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  Object.assign(globalThis, {
    window,
    document: window.document,
    Node: window.Node,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    MutationObserver: window.MutationObserver,
  });
  Object.defineProperty(window, 'location', {
    value: { href: 'about:blank' },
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

describe('content-filter mount/unmount', () => {
  let container: HTMLDivElement;
  let moduleUnderTest: typeof import('./index.ts').default;
  let runInterval: (() => void) | null;
  let nextIntervalId: number;
  let setIntervalSpy: ReturnType<typeof mock>;
  let clearIntervalSpy: ReturnType<typeof mock>;

  beforeEach(async () => {
    sendMessageStub.mockClear();
    installDom(`
      <main>
        <div id="high" style="border-left: 2px dotted orange">focus focus planning deep work focus</div>
        <div id="low" style="opacity: 0.8">sports gossip random memes</div>
      </main>
    `);

    container = document.createElement('div');
    document.body.appendChild(container);

    runInterval = null;
    nextIntervalId = 1;
    setIntervalSpy = mock((fn: TimerHandler) => {
      runInterval = () => {
        if (typeof fn === 'function') {
          fn();
        }
      };
      const id = nextIntervalId;
      nextIntervalId += 1;
      return id;
    });
    clearIntervalSpy = mock((_id?: number) => {});
    globalThis.setInterval = setIntervalSpy as unknown as typeof setInterval;
    globalThis.clearInterval = clearIntervalSpy as unknown as typeof clearInterval;

    ({ default: moduleUnderTest } = await import('./index.ts'));
    moduleUnderTest.unmount();
  });

  afterEach(() => {
    moduleUnderTest.unmount();
  });

  it('mount queries sections and applies score-driven styling', async () => {
    moduleUnderTest.mount(container);
    await flushMicrotasks();

    const high = document.getElementById('high') as HTMLDivElement;
    const low = document.getElementById('low') as HTMLDivElement;

    expect(sendMessageStub).toHaveBeenCalledWith(
      'scoreTopics',
      expect.objectContaining({ topics: expect.any(Array) }),
    );
    expect(low.style.opacity).toBe('0.3');
    expect(low.style.transition).toContain('opacity');
    expect(high.style.borderLeft).toBe('3px solid #22c55e');
  });

  it('click on dimmed section restores opacity and reports signal', async () => {
    moduleUnderTest.mount(container);
    await flushMicrotasks();

    const low = document.getElementById('low') as HTMLDivElement;
    low.dispatchEvent(new window.Event('click', { bubbles: true }));

    expect(low.style.opacity).toBe('1');
    expect(sendMessageStub).toHaveBeenCalledWith(
      'reportSignal',
      expect.objectContaining({ type: 'click', value: 1 }),
    );
  });

  it('shows and removes highlight tooltip on hover', async () => {
    moduleUnderTest.mount(container);
    await flushMicrotasks();

    const high = document.getElementById('high') as HTMLDivElement;
    high.dispatchEvent(new window.Event('mouseenter', { bubbles: true }));

    const tooltip = container.querySelector('[data-content-filter-tooltip="true"]');
    expect(tooltip).not.toBeNull();
    expect(tooltip?.textContent).toContain('score');

    high.dispatchEvent(new window.Event('mouseleave', { bubbles: true }));
    expect(container.querySelector('[data-content-filter-tooltip="true"]')).toBeNull();
  });

  it('mutation observer processes newly added sections', async () => {
    moduleUnderTest.mount(container);
    await flushMicrotasks();

    const section = document.createElement('section');
    section.id = 'new-low';
    section.textContent = 'random social feed';
    document.body.appendChild(section);

    await flushMicrotasks();

    expect(section.style.opacity).toBe('0.3');
  });

  it('unmount restores styles and disconnects mutation observer updates', async () => {
    moduleUnderTest.mount(container);
    await flushMicrotasks();

    const high = document.getElementById('high') as HTMLDivElement;
    const low = document.getElementById('low') as HTMLDivElement;

    moduleUnderTest.unmount();

    expect(low.style.opacity).toBe('0.8');
    expect(high.style.borderLeft).toBe('2px dotted orange');
    expect(clearIntervalSpy).toHaveBeenCalledTimes(1);

    const late = document.createElement('section');
    late.textContent = 'sports gossip random memes';
    document.body.appendChild(late);
    await flushMicrotasks();

    expect(late.style.opacity).not.toBe('0.3');
  });

  it('distraction detector injects warning banner after threshold', async () => {
    const high = document.getElementById('high') as HTMLDivElement;
    high.textContent = 'sports gossip random memes';

    moduleUnderTest.mount(container);
    await flushMicrotasks();

    for (let i = 0; i < 12; i += 1) {
      runInterval?.();
    }

    const banner = container.querySelector('[data-content-filter-warning="true"]');
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('low-value content');
  });
});
