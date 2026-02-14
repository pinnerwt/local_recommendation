import '../../test-utils/setup.ts';
import { describe, it, expect, mock, beforeEach } from 'bun:test';
import { _getBuffer, _clearBuffer } from '../../infra/logging/logger.ts';
import { FeedSignalReporter } from './feed-signals.ts';

const makeFeedItem = (url: string) => ({
  url,
  title: 'Test',
  insight: '',
  domain: 'test.com',
  date: '2026-01-01',
  relevanceTag: 'high',
  topics: ['testing'],
  sourceType: 'blog' as const,
});

describe('FeedSignalReporter error logging', () => {
  beforeEach(() => {
    _clearBuffer();
  });

  it('logs error when reportSignal rejects on click', async () => {
    const error = new Error('network failure');

    const reporter = new FeedSignalReporter({
      reportSignal: mock(async () => { throw error; }),
    });

    reporter.reportClick(makeFeedItem('https://test.com/article'));
    await new Promise((r) => setTimeout(r, 50));

    const entries = _getBuffer();
    const errorEntry = entries.find(
      (e) => e.level === 'error' && e.message === 'feed signal reporting failed',
    );
    expect(errorEntry).toBeDefined();
    expect(errorEntry!.component).toBe('feature:discovery-feed');
    expect(errorEntry!.data).toEqual({ message: 'network failure', stack: expect.any(String) });
  });

  it('logs error when reportSignal rejects on scroll past', async () => {
    const error = new Error('timeout');

    const reporter = new FeedSignalReporter({
      reportSignal: mock(async () => { throw error; }),
    });

    reporter.reportScrollPast(makeFeedItem('https://test.com/page'));
    await new Promise((r) => setTimeout(r, 50));

    const entries = _getBuffer();
    const errorEntry = entries.find(
      (e) => e.level === 'error' && e.message === 'feed signal reporting failed',
    );
    expect(errorEntry).toBeDefined();
    expect(errorEntry!.component).toBe('feature:discovery-feed');
    expect(errorEntry!.data).toEqual({ message: 'timeout', stack: expect.any(String) });
  });

  it('does not log error when reportSignal succeeds', async () => {
    const reporter = new FeedSignalReporter({
      reportSignal: mock(async () => {}),
    });

    reporter.reportClick(makeFeedItem('https://test.com/ok'));
    await new Promise((r) => setTimeout(r, 50));

    const entries = _getBuffer();
    const errorEntry = entries.find(
      (e) => e.level === 'error' && e.message === 'feed signal reporting failed',
    );
    expect(errorEntry).toBeUndefined();
  });
});
