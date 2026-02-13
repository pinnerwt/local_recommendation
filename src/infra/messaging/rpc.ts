import { sendMessage, onMessage } from './contracts.ts';
import type { ProtocolMap } from './contracts.ts';
import type { Browser } from 'wxt/browser';

export { sendMessage, onMessage };

export type MessageHandler<K extends keyof ProtocolMap> = Parameters<
  typeof onMessage<K>
>[1];

export interface StreamMessage {
  type: 'chunk' | 'done' | 'error';
  data?: string;
}

export interface StreamConnection {
  send(data: unknown): void;
  onChunk(handler: (chunk: string) => void): void;
  onDone(handler: () => void): void;
  onError(handler: (error: string) => void): void;
  disconnect(): void;
}

export function createStreamPort(name: string): StreamConnection {
  const port = browser.runtime.connect({ name });
  const chunkHandlers: Array<(chunk: string) => void> = [];
  const doneHandlers: Array<() => void> = [];
  const errorHandlers: Array<(error: string) => void> = [];

  port.onMessage.addListener((msg: StreamMessage) => {
    switch (msg.type) {
      case 'chunk':
        chunkHandlers.forEach((h) => h(msg.data ?? ''));
        break;
      case 'done':
        doneHandlers.forEach((h) => h());
        break;
      case 'error':
        errorHandlers.forEach((h) => h(msg.data ?? 'Unknown error'));
        break;
    }
  });

  return {
    send(data: unknown) {
      port.postMessage(data);
    },
    onChunk(handler) {
      chunkHandlers.push(handler);
    },
    onDone(handler) {
      doneHandlers.push(handler);
    },
    onError(handler) {
      errorHandlers.push(handler);
    },
    disconnect() {
      port.disconnect();
    },
  };
}

export type StreamPortHandler = (
  port: Browser.runtime.Port,
  message: unknown,
) => void;

export function handleStreamPorts(
  portName: string,
  handler: StreamPortHandler,
): void {
  browser.runtime.onConnect.addListener((port: Browser.runtime.Port) => {
    if (port.name !== portName) return;
    port.onMessage.addListener((msg: unknown) => handler(port, msg));
  });
}
