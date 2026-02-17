import { describe, it, expect, beforeEach, mock } from 'bun:test';

interface ToneClassifyRequest {
  type: 'classify';
  id: string;
  text: string;
}

interface ToneResultResponse {
  type: 'result';
  id: string;
  emotions: Record<string, number>;
}

interface ToneErrorResponse {
  type: 'error';
  id: string;
  message: string;
}

type ToneWorkerResponse = ToneResultResponse | ToneErrorResponse;

const sharedPipeline = mock(async (_text: string, _opts: unknown) => [
  { label: 'joy', score: 0.9 },
  { label: 'optimism', score: 0.5 },
]);

mock.module('@xenova/transformers', () => ({
  pipeline: mock(async () => sharedPipeline),
}));

function getToneWorkerSelf() {
  return globalThis as unknown as {
    onmessage: ((event: MessageEvent<ToneClassifyRequest>) => void) | null;
    postMessage: (message: ToneWorkerResponse) => void;
  };
}

describe('tone-worker message protocol', () => {
  let postMessageMock: ReturnType<typeof mock>;
  let handler: (event: MessageEvent<ToneClassifyRequest>) => void;

  beforeEach(async () => {
    postMessageMock = mock((_msg: ToneWorkerResponse) => {});
    sharedPipeline.mockImplementation(async (_text: string, _opts: unknown) => [
      { label: 'joy', score: 0.9 },
      { label: 'optimism', score: 0.5 },
    ]);

    const self = getToneWorkerSelf();
    self.postMessage = postMessageMock;

    await import('./tone-worker.ts');
    handler = self.onmessage!;
  });

  it('returns emotion scores for classify request', async () => {
    const event = { data: { type: 'classify', id: 'req-1', text: 'I am happy' } } as MessageEvent<ToneClassifyRequest>;
    handler(event);
    await new Promise((r) => setTimeout(r, 50));

    expect(postMessageMock).toHaveBeenCalledWith({
      type: 'result',
      id: 'req-1',
      emotions: { joy: 0.9, optimism: 0.5 },
    });
  });

  it('returns error response when model call fails', async () => {
    sharedPipeline.mockImplementation(async () => { throw new Error('model load failed'); });

    const event = { data: { type: 'classify', id: 'req-2', text: 'test' } } as MessageEvent<ToneClassifyRequest>;
    handler(event);
    await new Promise((r) => setTimeout(r, 50));

    const lastCall = postMessageMock.mock.calls[postMessageMock.mock.calls.length - 1]![0] as ToneErrorResponse;
    expect(lastCall.type).toBe('error');
    expect(lastCall.id).toBe('req-2');
    expect(typeof lastCall.message).toBe('string');
  });
});
