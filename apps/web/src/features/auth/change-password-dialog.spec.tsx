// @vitest-environment jsdom
import { api, API_URL } from '@/lib/api/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { toast } from 'sonner';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { ChangePasswordDialog } from './change-password-dialog';

const server = setupServer();
const originalAdapter = api.instance.defaults.adapter;
beforeAll(() => {
  // Use the real client's fetch adapter with MSW's Node interceptor in jsdom.
  api.instance.defaults.adapter = 'fetch';
  server.listen({ onUnhandledFrame: 'error' });
});
afterAll(() => {
  server.close();
  api.instance.defaults.adapter = originalAdapter;
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.restoreAllMocks();
});
function open() {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <ChangePasswordDialog />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
}
function fill() {
  fireEvent.change(screen.getByLabelText('Current password'), {
    target: { value: 'Current-example-password' },
  });
  fireEvent.change(screen.getByLabelText('New password'), {
    target: { value: 'New-example-password!42' },
  });
  fireEvent.change(screen.getByLabelText('Confirm new password'), {
    target: { value: 'New-example-password!42' },
  });
}
it('closes on success and reports a confirmed password change without navigation', async () => {
  let body: unknown;
  server.use(
    http.post(`${API_URL}/api/auth/password`, async ({ request }) => {
      body = await request.json();
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const success = vi.spyOn(toast, 'success');
  open();
  fill();
  fireEvent.click(screen.getByRole('button', { name: 'Save password' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(body).toEqual({
    currentPassword: 'Current-example-password',
    newPassword: 'New-example-password!42',
  });
  expect(success).toHaveBeenCalledWith('Password changed successfully');
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
  expect(
    (screen.getByLabelText('Current password') as HTMLInputElement).value,
  ).toBe('');
});
it('keeps the dialog open on rejection and does not announce success', async () => {
  server.use(
    http.post(`${API_URL}/api/auth/password`, () =>
      HttpResponse.json(
        { message: 'Current password is incorrect' },
        { status: 400 },
      ),
    ),
  );
  const success = vi.spyOn(toast, 'success');
  open();
  fill();
  fireEvent.click(screen.getByRole('button', { name: 'Save password' }));
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toContain(
      'Current password is incorrect',
    ),
  );
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(success).not.toHaveBeenCalled();
});
it('clears fields when cancelled and refuses mismatched confirmation', () => {
  open();
  fill();
  fireEvent.change(screen.getByLabelText('Confirm new password'), {
    target: { value: 'different' },
  });
  expect(
    (screen.getByRole('button', { name: 'Save password' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
  expect(
    (screen.getByLabelText('New password') as HTMLInputElement).value,
  ).toBe('');
});
