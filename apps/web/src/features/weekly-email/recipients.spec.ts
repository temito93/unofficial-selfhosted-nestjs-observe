import { describe, expect, it } from 'vitest';
import { parseRecipients } from './recipients';
describe('weekly email recipients', () => {
  it('normalizes and deduplicates common pasted lists', () =>
    expect(
      parseRecipients(' A@example.test\na@example.test;B@example.test, '),
    ).toEqual(['a@example.test', 'b@example.test']));
  it('preserves invalid addresses for server-side validation and permits clearing', () => {
    expect(parseRecipients('  ')).toEqual([]);
    expect(parseRecipients('invalid')).toEqual(['invalid']);
  });
});
