import React, { useEffect, useRef, useState } from 'react';
import { BackdropTheme } from './DynamicBackdrop';

interface RevealProps {
  children: React.ReactNode;
  className?: string;
  theme?: BackdropTheme;
  id?: string;
  as?: 'section' | 'div' | 'footer';
  delayMs?: number;
}

export function Reveal({
  children,
  className = '',
  theme,
  id,
  as: Tag = 'section',
  delayMs = 0,
}: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -32px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag
      ref={ref as React.RefObject<never>}
      id={id}
      data-bg-theme={theme}
      style={delayMs ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`ts-reveal ${visible ? 'ts-visible' : ''} ${className}`}
    >
      {children}
    </Tag>
  );
}
