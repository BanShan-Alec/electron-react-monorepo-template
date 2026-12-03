import { describe, expect, it } from 'vitest';
import { formatPayload } from '@/features/architecture/format-payload';

describe('formatPayload', () => {
  it('renders a system.ping payload as two-space indented JSON', () => {
    expect(
      formatPayload({ message: 'pong', timestamp: 1, serverTime: '12:00:00', mainDurationMs: 0.4 }),
    ).toBe(
      [
        '{',
        '  "message": "pong",',
        '  "timestamp": 1,',
        '  "serverTime": "12:00:00",',
        '  "mainDurationMs": 0.4',
        '}',
      ].join('\n'),
    );
  });

  it('keeps the semantic error fields of a payload that carries them', () => {
    const output = formatPayload({ reason: 'boom', code: 'DIVIDE_BY_ZERO' });

    expect(output).toContain('"code": "DIVIDE_BY_ZERO"');
  });

  it('falls back to String instead of throwing on a circular payload', () => {
    const circular: Record<string, unknown> = { message: 'pong' };
    circular.self = circular;

    expect(() => formatPayload(circular)).not.toThrow();
    expect(formatPayload(circular)).toBe('[object Object]');
  });

  it('falls back to String on undefined, which JSON.stringify cannot represent', () => {
    expect(formatPayload(undefined)).toBe('undefined');
  });
});
