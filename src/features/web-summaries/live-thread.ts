import type { SummarizedResult } from './summarizer.ts';

export interface LiveThreadState {
  expanded: boolean;
  loading: boolean;
  query: string;
  result: SummarizedResult | null;
  error: string | null;
}

export class LiveThread {
  private state: LiveThreadState = {
    expanded: false,
    loading: false,
    query: '',
    result: null,
    error: null,
  };

  constructor(
    private readonly onStateChange: (state: LiveThreadState) => void,
  ) {}

  getState(): LiveThreadState {
    return {
      ...this.state,
      result: this.state.result
        ? {
            bullets: this.state.result.bullets.map((bullet) => ({
              text: bullet.text,
              citations: [...bullet.citations],
            })),
            sources: this.state.result.sources.map((source) => ({ ...source })),
          }
        : null,
    };
  }

  expand(): void {
    this.setState({ expanded: true });
  }

  collapse(): void {
    this.setState({ expanded: false });
  }

  startLoading(query: string): void {
    this.setState({
      loading: true,
      query,
      error: null,
      result: null,
    });
  }

  setResult(result: SummarizedResult): void {
    this.setState({
      result,
      loading: false,
      error: null,
    });
  }

  setError(error: string): void {
    this.setState({
      error,
      loading: false,
    });
  }

  appendBullet(bullet: { text: string; citations: number[] }): void {
    const existing =
      this.state.result ??
      ({
        bullets: [],
        sources: [],
      } satisfies SummarizedResult);

    this.setState({
      result: {
        ...existing,
        bullets: [...existing.bullets, bullet],
      },
    });
  }

  private setState(patch: Partial<LiveThreadState>): void {
    this.state = { ...this.state, ...patch };
    this.onStateChange(this.getState());
  }
}
