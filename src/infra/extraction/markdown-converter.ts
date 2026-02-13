import TurndownService from 'turndown';

export interface ConverterOptions {
  headingStyle?: 'atx' | 'setext';
  codeBlockStyle?: 'fenced' | 'indented';
  stripElements?: string[];
}

const DEFAULT_STRIP_ELEMENTS = [
  'script', 'style', 'noscript', 'nav', 'footer', 'header', 'iframe', 'svg',
];

export class MarkdownConverter {
  private readonly service: TurndownService;

  constructor(options: ConverterOptions = {}) {
    this.service = new TurndownService({
      headingStyle: options.headingStyle ?? 'atx',
      codeBlockStyle: options.codeBlockStyle ?? 'fenced',
      bulletListMarker: '*',
    });

    const strip = options.stripElements ?? DEFAULT_STRIP_ELEMENTS;
    this.service.remove(strip as TurndownService.Filter);
  }

  convert(html: string): string {
    return this.service.turndown(html).trim();
  }
}
