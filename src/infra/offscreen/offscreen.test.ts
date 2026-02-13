import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { OffscreenManager } from './offscreen-manager.ts';

describe('OffscreenManager', () => {
  let createDocument: ReturnType<typeof mock>;
  let closeDocument: ReturnType<typeof mock>;
  let hasDocument: ReturnType<typeof mock>;
  let manager: OffscreenManager;

  beforeEach(() => {
    createDocument = mock(async () => {});
    closeDocument = mock(async () => {});
    hasDocument = mock(async () => false);

    manager = new OffscreenManager({
      createDocument,
      closeDocument,
      hasDocument,
    });
  });

  it('ensureCreated creates document when none exists', async () => {
    await manager.ensureCreated();

    expect(hasDocument).toHaveBeenCalledTimes(1);
    expect(createDocument).toHaveBeenCalledTimes(1);
    expect(createDocument).toHaveBeenCalledWith({
      url: '/entrypoints/offscreen.html',
      reasons: ['WORKERS'],
      justification: 'Run background LLM and recommendation jobs',
    });
    expect(manager.isActive()).toBe(true);
  });

  it('ensureCreated does NOT create if already active', async () => {
    hasDocument.mockResolvedValue(true);

    await manager.ensureCreated();
    await manager.ensureCreated();

    expect(createDocument).toHaveBeenCalledTimes(0);
    expect(manager.isActive()).toBe(true);
  });

  it('destroy closes document and marks inactive', async () => {
    await manager.ensureCreated();

    closeDocument.mockResolvedValue(undefined);
    hasDocument.mockResolvedValue(true);

    await manager.destroy();

    expect(closeDocument).toHaveBeenCalledTimes(1);
    expect(manager.isActive()).toBe(false);
  });

  it('destroy is no-op if not active', async () => {
    await manager.destroy();

    expect(closeDocument).not.toHaveBeenCalled();
    expect(manager.isActive()).toBe(false);
  });

  it('isActive returns correct state', async () => {
    expect(manager.isActive()).toBe(false);

    await manager.ensureCreated();
    expect(manager.isActive()).toBe(true);

    hasDocument.mockResolvedValue(true);
    await manager.destroy();
    expect(manager.isActive()).toBe(false);
  });

  it('re-create after destroy works', async () => {
    hasDocument.mockResolvedValue(false);
    await manager.ensureCreated();

    hasDocument.mockResolvedValue(true);
    await manager.destroy();

    hasDocument.mockResolvedValue(false);
    await manager.ensureCreated();

    expect(createDocument).toHaveBeenCalledTimes(2);
    expect(closeDocument).toHaveBeenCalledTimes(1);
    expect(manager.isActive()).toBe(true);
  });
});
