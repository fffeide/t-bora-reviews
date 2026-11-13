import type { Tenant } from '../api/types';

export function getTrialEndTime(value?: string): number | null {
  if (!value) return null;
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function hasProAccess(tenant?: Pick<Tenant, 'plan' | 'trialEndsAt'> | null): boolean {
  if (tenant?.plan !== 'pro') return false;
  if (!tenant.trialEndsAt) return true;
  const end = getTrialEndTime(tenant.trialEndsAt);
  return end !== null && end > Date.now();
}

export function getTrialDaysRemaining(value?: string): number | null {
  const end = getTrialEndTime(value);
  return end === null ? null : Math.max(0, Math.ceil((end - Date.now()) / 86400000));
}
