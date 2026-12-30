import type { DetectedLanguage, WhatsAppConnectionStatus } from '../types.ts';

export function formatTime(ts: number | null | undefined): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeWithSeconds(ts: number | null | undefined): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatRelativeTime(ts: number | null | undefined): string {
  if (!ts) return '—';
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatUptime(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export function formatLanguage(lang: DetectedLanguage): string {
  switch (lang) {
    case 'sw':
      return 'Kiswahili';
    case 'en':
      return 'English';
    case 'mixed':
      return 'Swahili / English';
    default:
      return 'Auto';
  }
}

export function getStatusMeta(status: WhatsAppConnectionStatus): {
  label: string;
  description: string;
  tone: 'success' | 'warning' | 'error' | 'neutral';
} {
  switch (status) {
    case 'connected':
      return {
        label: 'Connected',
        description: 'Live session active on WhatsApp Web.',
        tone: 'success',
      };
    case 'qr_ready':
      return {
        label: 'Awaiting QR scan',
        description: 'Open WhatsApp on your phone to link this bot.',
        tone: 'warning',
      };
    case 'starting':
      return {
        label: 'Starting',
        description: 'Initializing Baileys WhatsApp Web session.',
        tone: 'neutral',
      };
    case 'connecting':
      return {
        label: 'Connecting',
        description: 'Authenticating with WhatsApp servers.',
        tone: 'warning',
      };
    case 'reconnecting':
      return {
        label: 'Reconnecting',
        description: 'Connection interrupted. Retrying automatically.',
        tone: 'warning',
      };
    case 'logged_out':
      return {
        label: 'Logged out',
        description: 'Session ended from your phone. Reset to pair again.',
        tone: 'error',
      };
    case 'error':
      return {
        label: 'Connection error',
        description: 'Check system logs or reset session to generate a fresh QR.',
        tone: 'error',
      };
    case 'disconnected':
      return {
        label: 'Disconnected',
        description: 'Paused manually. Saved session is preserved.',
        tone: 'neutral',
      };
    default:
      return {
        label: 'Idle',
        description: 'Ready to connect to WhatsApp Web.',
        tone: 'neutral',
      };
  }
}
