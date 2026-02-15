export interface ColorPickerDeps {
  loadColor: () => Promise<string>;
  saveColor: (color: string) => Promise<void>;
}

export const DEFAULT_COLOR = '#4A90D9';

export function createColorPickerSection(deps: ColorPickerDeps) {
  let currentColor = DEFAULT_COLOR;

  return {
    getColor(): string {
      return currentColor;
    },

    async load(): Promise<string> {
      const loaded = await deps.loadColor();
      currentColor = loaded || DEFAULT_COLOR;
      return currentColor;
    },

    async save(color: string): Promise<void> {
      currentColor = color;
      await deps.saveColor(color);
    },
  };
}
