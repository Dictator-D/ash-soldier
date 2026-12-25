import React from 'react';
import type { Lang } from '../config/i18n';

interface Props {
  lang: Lang;
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  public state: State = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unknown error' };
  }

  public componentDidCatch(error: Error): void {
    console.error('ASH SOLDIER runtime error caught:', error);
  }

  public render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;
    const isFa = this.props.lang === 'fa';
    return (
      <div
        dir={isFa ? 'rtl' : 'ltr'}
        style={{
          position: 'fixed',
          inset: 0,
          background: '#121417',
          color: '#e6dfd1',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '14px',
          padding: '24px',
          fontFamily: isFa ? 'Vazirmatn, sans-serif' : 'Chakra Petch, sans-serif',
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: '20px', fontWeight: 700, color: '#e08b36' }}>
          {isFa ? 'خطا در راه‌اندازی موتور گرافیکی' : 'GRAPHICS ENGINE RECOVERY'}
        </div>
        <div style={{ fontSize: '13px', opacity: 0.78, maxWidth: '460px', lineHeight: 1.7 }}>
          {this.state.message}
        </div>
        <button
          type="button"
          className="tac-btn tac-btn-primary"
          onClick={() => window.location.reload()}
        >
          {isFa ? 'راه‌اندازی مجدد' : 'RELOAD GAME'}
        </button>
      </div>
    );
  }
}
