import { RefObject, useEffect } from 'react';

const SELECTOR = '.card, [data-reveal]';

/**
 * Fade cards in as they scroll into view. Cards already on screen are left alone (no flash, no
 * delay to the first paint); only ones below the fold get the .reveal class. New cards added
 * later (tab switches, new results) are picked up too. Does nothing under reduced motion.
 */
export function useScrollReveal(root: RefObject<HTMLElement | null>, key: unknown) {
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const io = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('is-visible');
        io.unobserve(e.target);
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });

    const seen = new WeakSet<Element>();
    const scan = () => {
      el.querySelectorAll(SELECTOR).forEach(node => {
        if (seen.has(node)) return;
        seen.add(node);
        if (node.getBoundingClientRect().top < window.innerHeight) return;
        node.classList.add('reveal');
        io.observe(node);
      });
    };
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
      // Never leave anything hidden if the effect is torn down mid-way
      el.querySelectorAll('.reveal:not(.is-visible)').forEach(n => n.classList.add('is-visible'));
    };
  }, [root, key]);
}
