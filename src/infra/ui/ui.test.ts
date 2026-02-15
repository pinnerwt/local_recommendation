import { describe, it, expect, beforeEach, mock } from 'bun:test';
import '../../test-utils/setup.ts';
import { parseHTML } from 'linkedom';
import { mountShadowRoot, unmountShadowRoot } from './shadow-root.ts';
import { BreathingLight } from './breathing-light.ts';
import {
  FeatureRegistry,
  type FeatureModule,
  type PageContext,
} from './feature-registry.ts';

function createDocument() {
  const { document } = parseHTML('<!DOCTYPE html><html><body></body></html>');
  return document;
}

describe('mountShadowRoot', () => {
  let doc: Document;

  beforeEach(() => {
    doc = createDocument();
  });

  it('creates a host element and attaches shadow root', () => {
    const { host, shadow, container } = mountShadowRoot(doc);
    expect(host).toBeDefined();
    expect(shadow).toBeDefined();
    expect(container).toBeDefined();
    expect(doc.body.contains(host)).toBe(true);
  });

  it('returns a valid shadow root object', () => {
    const { shadow } = mountShadowRoot(doc);
    expect(shadow).toBeDefined();
    expect(typeof shadow.appendChild).toBe('function');
  });

  it('container is inside shadow root', () => {
    const { shadow, container } = mountShadowRoot(doc);
    expect(shadow.contains(container)).toBe(true);
  });

  it('host element has a unique id', () => {
    const { host } = mountShadowRoot(doc);
    expect(host.id).toContain('web-algorithm');
  });

  it('uses custom host id when provided', () => {
    const { host } = mountShadowRoot(doc, { hostId: 'my-ext-root' });
    expect(host.id).toBe('my-ext-root');
  });
});

describe('unmountShadowRoot', () => {
  it('removes the host element from document', () => {
    const doc = createDocument();
    const { host } = mountShadowRoot(doc);
    expect(doc.body.contains(host)).toBe(true);
    unmountShadowRoot(doc, host.id);
    expect(doc.body.contains(host)).toBe(false);
  });

  it('does not throw when host does not exist', () => {
    const doc = createDocument();
    expect(() => unmountShadowRoot(doc, 'nonexistent')).not.toThrow();
  });
});

describe('BreathingLight', () => {
  let doc: Document;

  beforeEach(() => {
    doc = createDocument();
  });

  it('injects a style element with animation keyframes', () => {
    const light = new BreathingLight(doc, { color: '#3b82f6' });
    light.enable();
    const style = doc.querySelector('style[data-breathing-light]');
    expect(style).not.toBeNull();
    expect(style!.textContent).toContain('keyframes');
    expect(style!.textContent).toContain('breathing-light');
    light.disable();
  });

  it('applies border animation to document body', () => {
    const light = new BreathingLight(doc, { color: '#ff0000' });
    light.enable();
    const bodyStyle = doc.body.getAttribute('style') ?? '';
    expect(bodyStyle).toContain('breathing-light');
    light.disable();
  });

  it('uses the configured color', () => {
    const light = new BreathingLight(doc, { color: '#00ff00' });
    light.enable();
    const style = doc.querySelector('style[data-breathing-light]');
    expect(style!.textContent).toContain('#00ff00');
    light.disable();
  });

  it('removes animation on disable', () => {
    const light = new BreathingLight(doc, { color: '#3b82f6' });
    light.enable();
    light.disable();
    const style = doc.querySelector('style[data-breathing-light]');
    expect(style).toBeNull();
  });

  it('updates color when changed', () => {
    const light = new BreathingLight(doc, { color: '#3b82f6' });
    light.enable();
    light.updateColor('#ff0000');
    const style = doc.querySelector('style[data-breathing-light]');
    expect(style!.textContent).toContain('#ff0000');
    expect(style!.textContent).not.toContain('#3b82f6');
    light.disable();
  });

  it('is idempotent when enabled multiple times', () => {
    const light = new BreathingLight(doc, { color: '#3b82f6' });
    light.enable();
    light.enable();
    const styles = doc.querySelectorAll('style[data-breathing-light]');
    expect(styles.length).toBe(1);
    light.disable();
  });
});

describe('FeatureRegistry', () => {
  let registry: FeatureRegistry;

  const createMockFeature = (
    id: string,
    shouldActivate: boolean = true,
  ): FeatureModule => ({
    id,
    shouldActivate: mock(() => shouldActivate),
    mount: mock(() => {}),
    unmount: mock(() => {}),
  });

  const defaultContext: PageContext = {
    url: 'https://example.com/article',
    domain: 'example.com',
  };

  beforeEach(() => {
    registry = new FeatureRegistry();
  });

  it('registers a feature module', () => {
    const feature = createMockFeature('test-feature');
    registry.register(feature);
    expect(registry.getRegistered()).toHaveLength(1);
    expect(registry.getRegistered()[0]!.id).toBe('test-feature');
  });

  it('activates features that pass shouldActivate check', () => {
    const container = {} as HTMLElement;
    const active = createMockFeature('active', true);
    const inactive = createMockFeature('inactive', false);

    registry.register(active);
    registry.register(inactive);
    registry.activateAll(container, defaultContext);

    expect(active.mount).toHaveBeenCalledTimes(1);
    expect(inactive.mount).not.toHaveBeenCalled();
  });

  it('passes container to mount', () => {
    const container = { id: 'shadow-container' } as unknown as HTMLElement;
    const feature = createMockFeature('test');

    registry.register(feature);
    registry.activateAll(container, defaultContext);

    expect(feature.mount).toHaveBeenCalledWith(container, undefined);
  });

  it('passes ExtractionPlan to mount when provided', () => {
    const container = { id: 'shadow-container' } as unknown as HTMLElement;
    const feature = createMockFeature('test');
    const plan = {
      version: 1,
      domain: 'example.com',
      selectors: { title: '.headline' },
      transforms: [],
      contentSelector: 'article',
      stripSelectors: ['.ads'],
      primaryLinkSelector: '.story-link',
    };

    registry.register(feature);
    registry.activateAll(container, defaultContext, undefined, plan);

    expect(feature.mount).toHaveBeenCalledWith(container, plan);
  });

  it('passes page context to shouldActivate', () => {
    const feature = createMockFeature('test');

    registry.register(feature);
    registry.activateAll({} as HTMLElement, defaultContext);

    expect(feature.shouldActivate).toHaveBeenCalledWith(
      defaultContext.url,
      defaultContext,
    );
  });

  it('deactivates all active features', () => {
    const f1 = createMockFeature('f1', true);
    const f2 = createMockFeature('f2', true);

    registry.register(f1);
    registry.register(f2);
    registry.activateAll({} as HTMLElement, defaultContext);
    registry.deactivateAll();

    expect(f1.unmount).toHaveBeenCalledTimes(1);
    expect(f2.unmount).toHaveBeenCalledTimes(1);
  });

  it('only unmounts features that were activated', () => {
    const active = createMockFeature('active', true);
    const inactive = createMockFeature('inactive', false);

    registry.register(active);
    registry.register(inactive);
    registry.activateAll({} as HTMLElement, defaultContext);
    registry.deactivateAll();

    expect(active.unmount).toHaveBeenCalledTimes(1);
    expect(inactive.unmount).not.toHaveBeenCalled();
  });

  it('skips features disabled by toggles', () => {
    const feature = createMockFeature('predictive-preload', true);
    const toggles = { 'predictive-preload': false };

    registry.register(feature);
    registry.activateAll({} as HTMLElement, defaultContext, toggles);

    expect(feature.shouldActivate).not.toHaveBeenCalled();
    expect(feature.mount).not.toHaveBeenCalled();
  });

  it('activates features enabled by toggles', () => {
    const feature = createMockFeature('web-summaries', true);
    const toggles = { 'web-summaries': true };

    registry.register(feature);
    registry.activateAll({} as HTMLElement, defaultContext, toggles);

    expect(feature.mount).toHaveBeenCalledTimes(1);
  });

  it('returns list of active feature ids', () => {
    const f1 = createMockFeature('f1', true);
    const f2 = createMockFeature('f2', false);
    const f3 = createMockFeature('f3', true);

    registry.register(f1);
    registry.register(f2);
    registry.register(f3);
    registry.activateAll({} as HTMLElement, defaultContext);

    expect(registry.getActive()).toEqual(['f1', 'f3']);
  });
});
