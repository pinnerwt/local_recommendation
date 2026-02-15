export type EmbeddingPipeline = (
  texts: string[],
  options?: { pooling: string; normalize: boolean },
) => Promise<{ tolist: () => number[][] }>;

export interface EmbedderDeps {
  loadModel: () => Promise<EmbeddingPipeline>;
}

export interface LocalEmbedder {
  embed(texts: string[]): Promise<number[][]>;
  isReady(): boolean;
  initialize(): Promise<void>;
}

function l2Normalize(vector: number[]): number[] {
  const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
  if (norm === 0) return vector;
  return vector.map((v) => v / norm);
}

export function createLocalEmbedder(deps: EmbedderDeps): LocalEmbedder {
  let pipeline: EmbeddingPipeline | null = null;
  let initPromise: Promise<void> | null = null;

  async function initialize(): Promise<void> {
    if (pipeline) return;
    if (initPromise) {
      await initPromise;
      return;
    }
    initPromise = deps.loadModel().then((loaded) => {
      pipeline = loaded;
    });
    await initPromise;
  }

  async function embed(texts: string[]): Promise<number[][]> {
    if (!pipeline) await initialize();
    const result = await pipeline!(texts, { pooling: 'mean', normalize: true });
    return result.tolist().map(l2Normalize);
  }

  function isReady(): boolean {
    return pipeline !== null;
  }

  return { embed, initialize, isReady };
}
