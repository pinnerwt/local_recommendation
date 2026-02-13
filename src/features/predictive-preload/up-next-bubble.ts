import type { Prediction } from './predictor.ts';

export interface BubbleState {
  visible: boolean;
  prediction: Prediction | null;
  summary: string | null;
  dismissed: boolean;
}

export interface BubbleDeps {
  onNavigate: (url: string) => void;
  onDismiss: (prediction: Prediction) => void;
}

export interface UpNextBubbleController {
  getState: () => BubbleState;
  show: (prediction: Prediction, summary: string) => void;
  navigate: () => void;
  dismiss: () => void;
  reset: () => void;
}

const initialState = (): BubbleState => ({
  visible: false,
  prediction: null,
  summary: null,
  dismissed: false,
});

export function createUpNextBubbleController(
  deps: BubbleDeps,
): UpNextBubbleController {
  let state: BubbleState = initialState();

  return {
    getState: () => ({ ...state }),

    show(prediction, summary) {
      if (state.dismissed) {
        state = {
          ...state,
          visible: false,
          prediction: null,
          summary: null,
        };
        return;
      }

      state = {
        visible: true,
        prediction,
        summary,
        dismissed: false,
      };
    },

    navigate() {
      if (!state.visible || !state.prediction) {
        return;
      }

      deps.onNavigate(state.prediction.url);
    },

    dismiss() {
      if (!state.prediction) {
        return;
      }

      deps.onDismiss(state.prediction);
      state = {
        visible: false,
        prediction: null,
        summary: null,
        dismissed: true,
      };
    },

    reset() {
      state = initialState();
    },
  };
}
