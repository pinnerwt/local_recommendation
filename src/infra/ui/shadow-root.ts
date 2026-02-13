const DEFAULT_HOST_ID = 'web-algorithm-ext-root';

export interface ShadowRootMount {
  host: HTMLElement;
  shadow: ShadowRoot;
  container: HTMLDivElement;
}

export interface MountOptions {
  hostId?: string;
}

export function mountShadowRoot(
  doc: Document,
  options: MountOptions = {},
): ShadowRootMount {
  const hostId = options.hostId ?? DEFAULT_HOST_ID;

  const host = doc.createElement('div');
  host.id = hostId;
  doc.body.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });

  const container = doc.createElement('div');
  container.setAttribute('data-role', 'extension-container');
  shadow.appendChild(container);

  return { host, shadow, container };
}

export function unmountShadowRoot(doc: Document, hostId: string): void {
  const host = doc.getElementById(hostId);
  host?.remove();
}
