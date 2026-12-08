import { describe, expect, it } from 'vitest';
import { formatVital, parseOrigins, rateVital } from './vitals';

describe('browser vitals', () => {
  it('rates against the web.dev thresholds', () => {
    expect(rateVital('lcpMs', 2400)).toBe('good');
    expect(rateVital('lcpMs', 3000)).toBe('needs-improvement');
    expect(rateVital('lcpMs', 4100)).toBe('poor');
    expect(rateVital('cls', 0.3)).toBe('poor');
    expect(rateVital('inpMs', null)).toBeNull();
  });

  it('formats milliseconds, seconds and CLS', () => {
    expect(formatVital('lcpMs', 820.4)).toBe('820 ms');
    expect(formatVital('lcpMs', 2345)).toBe('2.35 s');
    expect(formatVital('cls', 0.0213)).toBe('0.021');
    expect(formatVital('ttfbMs', null)).toBe('—');
  });

  it('parses one origin per line', () => {
    expect(
      parseOrigins(
        'https://a.example.com/\nhttp://localhost:4003, https://a.example.com',
      ),
    ).toEqual(['https://a.example.com', 'http://localhost:4003']);
  });
});
