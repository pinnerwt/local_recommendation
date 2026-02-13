const STYLE_ATTR = 'data-breathing-light';
const ANIMATION_NAME = 'breathing-light';

export interface BreathingLightOptions {
  color: string;
}

export class BreathingLight {
  private styleEl: HTMLStyleElement | null = null;
  private color: string;
  private enabled = false;

  constructor(
    private readonly doc: Document,
    options: BreathingLightOptions,
  ) {
    this.color = options.color;
  }

  enable(): void {
    if (this.enabled) return;
    this.enabled = true;
    this.injectStyle();
    this.applyAnimation();
  }

  disable(): void {
    if (!this.enabled) return;
    this.enabled = false;
    this.removeStyle();
    this.removeAnimation();
  }

  updateColor(color: string): void {
    this.color = color;
    if (this.enabled) {
      this.removeStyle();
      this.injectStyle();
      this.applyAnimation();
    }
  }

  private injectStyle(): void {
    this.styleEl = this.doc.createElement('style');
    this.styleEl.setAttribute(STYLE_ATTR, '');
    this.styleEl.textContent = this.buildCss();
    this.doc.head.appendChild(this.styleEl);
  }

  private removeStyle(): void {
    this.styleEl?.remove();
    this.styleEl = null;
  }

  private applyAnimation(): void {
    const current = this.doc.body.getAttribute('style') ?? '';
    const animStyle = `animation: ${ANIMATION_NAME} 2s ease-in-out infinite; box-shadow: 0 0 8px ${this.color};`;
    this.doc.body.setAttribute('style', `${current} ${animStyle}`.trim());
  }

  private removeAnimation(): void {
    const style = this.doc.body.getAttribute('style') ?? '';
    const cleaned = style
      .replace(/animation:\s*breathing-light[^;]*;?/g, '')
      .replace(/box-shadow:\s*0\s+0\s+8px[^;]*;?/g, '')
      .trim();
    if (cleaned) {
      this.doc.body.setAttribute('style', cleaned);
    } else {
      this.doc.body.removeAttribute('style');
    }
  }

  private buildCss(): string {
    return `
@keyframes ${ANIMATION_NAME} {
  0%, 100% { box-shadow: 0 0 4px ${this.color}40; }
  50% { box-shadow: 0 0 16px ${this.color}; }
}
`.trim();
  }
}
