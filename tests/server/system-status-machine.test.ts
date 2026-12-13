// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { parseMemoryBytes } from '../../server/system-status/overview.js';

describe('memory in bytes', () => {
  it('reads used and total from /proc/meminfo, in bytes', () => {
    const text =
      'MemTotal:        8000000 kB\nMemFree:  100 kB\nMemAvailable:    3000000 kB\n';
    expect(parseMemoryBytes(text)).toEqual({
      used: 5_000_000 * 1024,
      total: 8_000_000 * 1024,
    });
  });

  it('says nothing when the file has no such lines', () => {
    expect(parseMemoryBytes('Nothing: 1 kB\n')).toBeUndefined();
    expect(
      parseMemoryBytes('MemTotal: 0 kB\nMemAvailable: 0 kB\n'),
    ).toBeUndefined();
  });
});
