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

type ToneClassifyPipeline = (
  text: string,
  options: { top_k: number | null },
) => Promise<Array<{ label: string; score: number }>>;

let tonePipelineInstance: ToneClassifyPipeline | null = null;

async function loadTonePipeline(): Promise<ToneClassifyPipeline> {
  if (tonePipelineInstance) return tonePipelineInstance;
  const { pipeline } = await import('@xenova/transformers');
  const loader = pipeline as unknown as (
    task: string,
    model: string,
    options: { quantized: boolean },
  ) => Promise<ToneClassifyPipeline>;
  tonePipelineInstance = await loader(
    'text-classification',
    'SamLowe/roberta-base-go_emotions',
    { quantized: true },
  );
  return tonePipelineInstance;
}

const toneWorkerSelf = globalThis as unknown as {
  onmessage: ((event: MessageEvent<ToneClassifyRequest>) => void) | null;
  postMessage: (message: ToneWorkerResponse) => void;
};

export type { ToneClassifyRequest, ToneWorkerResponse };

toneWorkerSelf.onmessage = async (event: MessageEvent<ToneClassifyRequest>) => {
  const { id, text } = event.data;

  try {
    const model = await loadTonePipeline();
    const results = await model(text, { top_k: null });
    const emotions: Record<string, number> = {};
    for (const { label, score } of results) {
      emotions[label] = score;
    }
    toneWorkerSelf.postMessage({ type: 'result', id, emotions });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown classification error';
    toneWorkerSelf.postMessage({ type: 'error', id, message });
  }
};
