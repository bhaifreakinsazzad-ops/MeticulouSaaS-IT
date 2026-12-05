import React from 'react';
import { WifiOff } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const OfflineBanner: React.FC = () => {
  const { isOnline, t } = useApp();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-banner"
      style={{
        borderColor: 'var(--semantic-amber-border)',
        backgroundColor: 'var(--semantic-amber-bg)',
        color: 'var(--semantic-amber)',
      }}
      className="border-b px-4 py-2 text-xs font-medium"
    >
      <div className="mx-auto max-w-7xl flex items-center gap-2">
        <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{t.pwa.offlineBanner}</span>
      </div>
    </div>
  );
};
