import '../../../src/test-utils/setup.ts';
import { describe, it, expect, beforeEach, afterEach, mock, spyOn } from 'bun:test';
import {
  createLogger,
  _setDebugEnabled,
  _getBuffer,
  _clearBuffer,
} from './logger.ts';

describe('createLogger', () => {
  let spies: Array<{ mockRestore(): void }> = [];

  function spy(method: 'debug' | 'log' | 'warn' | 'error') {
    const s = spyOn(console, method).mockImplementation(() => {});
    spies.push(s);
    return s;
  }

  beforeEach(() => {
    _setDebugEnabled(false);
    _clearBuffer();
    spies = [];
  });

  afterEach(() => {
    for (const s of spies) s.mockRestore();
  });

  it('returns a frozen object with debug, info, warn, error methods', () => {
    const log = createLogger('test:component');
    expect(log.debug).toBeFunction();
    expect(log.info).toBeFunction();
    expect(log.warn).toBeFunction();
    expect(log.error).toBeFunction();
    expect(Object.isFrozen(log)).toBe(true);
  });

  describe('debug mode disabled (default)', () => {
    it('suppresses debug/info/warn output', () => {
      const debugSpy = spy('debug');
      const logSpy = spy('log');
      const warnSpy = spy('warn');

      const log = createLogger('test:gating');
      log.debug('hidden');
      log.info('hidden');
      log.warn('hidden');

      expect(debugSpy).not.toHaveBeenCalled();
      expect(logSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('always emits error-level logs', () => {
      const errorSpy = spy('error');

      const log = createLogger('test:error');
      log.error('critical failure');

      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy.mock.calls[0]?.[0]).toContain('[ERROR');
      expect(errorSpy.mock.calls[0]?.[0]).toContain('test:error');
      expect(errorSpy.mock.calls[0]?.[0]).toContain('critical failure');
    });

    it('does not buffer debug/info/warn entries', () => {
      const log = createLogger('test:buffer');
      log.debug('no buffer');
      log.info('no buffer');
      log.warn('no buffer');

      expect(_getBuffer()).toHaveLength(0);
    });

    it('buffers error entries', () => {
      spy('error');

      const log = createLogger('test:buffer');
      log.error('buffered');

      const buf = _getBuffer();
      expect(buf).toHaveLength(1);
      expect(buf[0]?.level).toBe('error');
      expect(buf[0]?.component).toBe('test:buffer');
      expect(buf[0]?.message).toBe('buffered');
    });
  });

  describe('debug mode enabled', () => {
    beforeEach(() => {
      _setDebugEnabled(true);
    });

    it('emits debug-level logs via console.debug', () => {
      const debugSpy = spy('debug');

      const log = createLogger('test:on');
      log.debug('visible');

      expect(debugSpy).toHaveBeenCalledTimes(1);
      expect(debugSpy.mock.calls[0]?.[0]).toContain('[DEBUG');
      expect(debugSpy.mock.calls[0]?.[0]).toContain('test:on');
      expect(debugSpy.mock.calls[0]?.[0]).toContain('visible');
    });

    it('emits info-level logs via console.log', () => {
      const logSpy = spy('log');

      const log = createLogger('test:on');
      log.info('visible');

      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(logSpy.mock.calls[0]?.[0]).toContain('[INFO');
    });

    it('emits warn-level logs via console.warn', () => {
      const warnSpy = spy('warn');

      const log = createLogger('test:on');
      log.warn('visible');

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy.mock.calls[0]?.[0]).toContain('[WARN');
    });

    it('buffers all log levels', () => {
      spy('debug');
      spy('log');
      spy('warn');
      spy('error');

      const log = createLogger('test:buffer');
      log.debug('d');
      log.info('i');
      log.warn('w');
      log.error('e');

      expect(_getBuffer()).toHaveLength(4);
    });
  });

  describe('output format', () => {
    beforeEach(() => {
      _setDebugEnabled(true);
    });

    it('formats output as [LEVEL HH:MM:SS.mmm component] message', () => {
      const debugSpy = spy('debug');

      const log = createLogger('content:bootstrap');
      log.debug('test message');

      const output = debugSpy.mock.calls[0]?.[0] as string;
      expect(output).toMatch(/^\[DEBUG \d{2}:\d{2}:\d{2}\.\d{3} content:bootstrap\] test message$/);
    });

    it('appends JSON data when provided', () => {
      const debugSpy = spy('debug');

      const log = createLogger('test:data');
      log.debug('with data', { count: 3 });

      const output = debugSpy.mock.calls[0]?.[0] as string;
      expect(output).toContain('{"count":3}');
    });

    it('formats Error objects with message and stack', () => {
      const errorSpy = spy('error');

      const log = createLogger('test:error');
      const err = new Error('boom');
      log.error('failed', err);

      const output = errorSpy.mock.calls[0]?.[0] as string;
      expect(output).toContain('boom');
    });

    it('serializes Error data in buffer entry', () => {
      spy('error');

      const log = createLogger('test:err');
      const err = new Error('fail');
      log.error('oops', err);

      const entry = _getBuffer()[0];
      expect(entry?.data).toEqual({ message: 'fail', stack: expect.any(String) });
    });

    it('handles message-only calls without trailing data', () => {
      const debugSpy = spy('debug');

      const log = createLogger('test:nodata');
      log.debug('clean');

      const output = debugSpy.mock.calls[0]?.[0] as string;
      expect(output).toMatch(/\] clean$/);
    });
  });

  describe('ring buffer', () => {
    it('caps buffer entries at RING_BUFFER_MAX when flushed', () => {
      _setDebugEnabled(true);
      spy('debug');

      const log = createLogger('test:cap');
      for (let i = 0; i < 510; i++) {
        log.debug(`entry-${i}`);
      }

      expect(_getBuffer().length).toBe(510);
    });
  });
});
