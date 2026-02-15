declare module '@xenova/transformers' {
  export function pipeline(
    task: string,
    model: string,
  ): Promise<
    (
      texts: string[],
      options: { pooling: string; normalize: boolean },
    ) => Promise<{ tolist: () => number[][] }>
  >;
}

interface EmbedRequest {
  type: 'embed';
  id: string;
  texts: string[];
}

interface EmbedResponse {
  type: 'result';
  id: string;
  vectors: number[][];
}

interface ErrorResponse {
  type: 'error';
  id: string;
  message: string;
}

type WorkerResponse = EmbedResponse | ErrorResponse;

type EmbedPipeline = (
  texts: string[],
  options: { pooling: string; normalize: boolean },
) => Promise<{ tolist: () => number[][] }>;

let pipelineInstance: EmbedPipeline | null = null;

async function loadPipeline(): Promise<EmbedPipeline> {
  if (pipelineInstance) return pipelineInstance;
  const { pipeline } = await import('@xenova/transformers');
  pipelineInstance = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
  return pipelineInstance;
}

const workerSelf = globalThis as unknown as {
  onmessage: ((event: MessageEvent<EmbedRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
};

workerSelf.onmessage = async (event: MessageEvent<EmbedRequest>) => {
  const { id, texts } = event.data;

  try {
    const model = await loadPipeline();
    const output = await model(texts, { pooling: 'mean', normalize: true });
    const vectors = output.tolist();
    workerSelf.postMessage({ type: 'result', id, vectors });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown embedding error';
    workerSelf.postMessage({ type: 'error', id, message });
  }
};
