import { expect, it } from 'vitest';
import { passwordEmail } from './smtp-password-mailer.js';
it('isolates password email content and rejects unsafe dashboard links', () => {
  const message = passwordEmail(
    'temporary<&"secret',
    'https://observe.example.test/login',
  );
  expect(message.html).toContain('temporary&lt;&amp;&quot;secret');
  expect(message.html).not.toContain('temporary<&"secret');
  expect(message.text).toContain('temporary<&"secret');
  expect(message.text).toContain('new password before accessing');
  expect(() => passwordEmail('secret', 'javascript:alert(1)')).toThrow();
});
