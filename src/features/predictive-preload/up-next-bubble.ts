import type { Prediction } from './predictor.ts';

export interface BubbleItem {
  prediction: Prediction;
  summary?: string;
}

export interface BubbleState {
  visible: boolean;
  items: BubbleItem[];
  dismissed: boolean;
}

export interface BubbleDeps {
  onNavigate: (url: string) => void;
  onDismiss: (prediction: Prediction) => void;
}

export interface UpNextBubbleController {
  getState: () => BubbleState;
  show: (items: BubbleItem[]) => void;
  navigate: (url: string) => void;
  dismiss: (url: string) => void;
  reset: () => void;
}

const initialState = (): BubbleState => ({
  visible: false,
  items: [],
  dismissed: false,
});

export function createUpNextBubbleController(
  deps: BubbleDeps,
): UpNextBubbleController {
  let state: BubbleState = initialState();

  return {
    getState: () => ({ ...state, items: [...state.items] }),

    show(items) {
      if (state.dismissed) {
        state = { ...state, visible: false, items: [] };
        return;
      }

      state = {
        visible: true,
        items,
        dismissed: false,
      };
    },

    navigate(url) {
      const item = state.items.find((i) => i.prediction.url === url);
      if (!item) return;

      deps.onNavigate(url);
    },

    dismiss(url) {
      const item = state.items.find((i) => i.prediction.url === url);
      if (!item) return;

      deps.onDismiss(item.prediction);
      const remaining = state.items.filter((i) => i.prediction.url !== url);

      if (remaining.length === 0) {
        state = { visible: false, items: [], dismissed: true };
      } else {
        state = { ...state, items: remaining };
      }
    },

    reset() {
      state = initialState();
    },
  };
}
