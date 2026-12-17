import type { ConsensusCategory, ProgressStatus } from '@/types';

export const formatMs = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

export function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export const CATEGORY_LABEL: Record<ConsensusCategory, string> = {
  strong: 'Strong agreement',
  moderate: 'Moderate agreement',
  low: 'Low agreement',
  insufficient: 'Insufficient evidence',
};

export const STATUS_LABEL: Record<ProgressStatus, string> = {
  waiting: 'Waiting',
  processing: 'Processing',
  completed: 'Completed',
  failed: 'Failed',
  timed_out: 'Timed out',
  malformed: 'Invalid response',
  not_configured: 'Not configured',
  disabled: 'Disabled',
};
