import { useRef, useEffect } from 'react';
import { easeOutCubic, clamp } from './easeOutCubic';

export function computeScrollTransition(
  scrollY: number,
  scrollHeight: number,
  innerHeight: number,
): number {
  const maxScroll = scrollHeight - innerHeight;
  if (maxScroll <= 0) return 0;
  const raw = clamp(scrollY / maxScroll, 0, 1);
  return easeOutCubic(raw);
}

export function useScrollTransition(): React.RefObject<number> {
  const ref = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      ref.current = computeScrollTransition(
        window.scrollY,
        document.body.scrollHeight,
        window.innerHeight,
      );
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return ref;
}
