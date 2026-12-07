export {
  dashboardUrl,
  mailReadiness,
  type MailConfig,
} from '../../mail/smtp.js';
export function deliveryOutcome(
  error: unknown,
): 'retryable' | 'failed' | 'unknown' {
  const e = (error && typeof error === 'object' ? error : {}) as {
    code?: string;
    command?: string;
    responseCode?: number;
  };
  if ((e.responseCode ?? 0) >= 500) return 'failed';
  if ((e.responseCode ?? 0) >= 400 && (e.responseCode ?? 0) < 500)
    return 'retryable';
  if (e.code === 'EAUTH') return 'failed';
  if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(e.code ?? ''))
    return 'retryable';
  return 'unknown';
}
