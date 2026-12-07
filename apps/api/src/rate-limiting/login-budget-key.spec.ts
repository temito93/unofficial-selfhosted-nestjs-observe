import { expect, it } from 'vitest';
import { loginBudgetKey } from './login-budget-key.js';

it('normalizes equivalent IP encodings without keeping raw addresses', () => {
  expect(loginBudgetKey('::ffff:198.51.100.10')).toBe(
    loginBudgetKey('198.51.100.10'),
  );
  expect(loginBudgetKey('0:0:0:0:0:ffff:c633:640a')).toBe(
    loginBudgetKey('198.51.100.10'),
  );
  expect(loginBudgetKey('2001:0db8:0:0:0:0:0:1')).toBe(
    loginBudgetKey('2001:db8::1'),
  );
  expect(loginBudgetKey('2001:db8::2')).not.toBe(loginBudgetKey('2001:db8::1'));
  expect(loginBudgetKey('198.51.100.10')).not.toContain('198.51.100.10');
});
