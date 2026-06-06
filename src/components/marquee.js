/**
 * Marquee Component (Simplified)
 *
 * Usage — minimal HTML, one attribute only:
 *   <div data-marquee>
 *     <div>item 1</div>
 *     <div>item 2</div>
 *   </div>
 *
 * Optional overrides via data attributes (all have defaults):
 *   <div data-marquee
 *        data-speed="5"
 *        data-direction="right"
 *        data-duplicates="1"
 *        data-parallax="10"
 *        data-fade="120px">
 *
 * data-speed:     1 = slowest, 10 = fastest (default 5)
 * data-direction: "left" (default) or "right"
 * data-duplicates: number of clones for seamless loop (default 1)
 * data-parallax:  horizontal drift on scroll in vw (default 10, 0 = off)
 * data-fade:      fade width on both left & right edges e.g. "120px", "" = disabled
 *                 on mobile (≤767px) automatically capped to 150px
 *
 * No nested wrappers needed — the script builds all required DOM internally.
 */

import { handleError } from '../utils/helpers';
import { logger } from '../utils/logger';
import { ensureGSAPLoaded } from './gsap';

const initializedWrappers = new WeakSet();

// ─── Defaults ────────────────────────────────────────────────────────────────
const DEFAULTS = {
  speed: 5,      // 1–10: 1 = slowest, 10 = fastest
  direction: 'left',
  duplicates: 1,
  parallax: 10,     // horizontal drift on scroll (vw units), 0 = off
  fade: '0px',   // both-side fade width, '' = disabled
};

// Duration range (seconds per full collection width):
// speed=1  → DURATION_MAX (slow crawl)
// speed=10 → DURATION_MIN (fast scroll)
const DURATION_MAX = 60;
const DURATION_MIN = 4;

const MOBILE_BREAKPOINT = 767; // px
const MOBILE_FADE_WIDTH = '150px';

// ─── Public API ──────────────────────────────────────────────────────────────

export async function initMarquee(scope = document) {
  const wrappers = Array.from(scope.querySelectorAll('[data-marquee]'));
  if (!wrappers.length) return;

  try {
    await ensureGSAPLoaded();
  } catch (error) {
    handleError(error, 'Marquee: GSAP load');
    return;
  }

  wrappers.forEach((wrapper) => {
    if (initializedWrappers.has(wrapper)) return;
    try {
      initInstance(wrapper);
    } catch (error) {
      handleError(error, 'Marquee: instance init');
    }
  });
}

export function cleanupMarquee() {
  // Full teardown: call killAllScrollTriggers() from gsap.js on page leave.
}

// ─── Private ─────────────────────────────────────────────────────────────────

/**
 * Resolves the fade width to use:
 * - If data-fade is not set or empty → no fade
 * - If on mobile (≤767px) and fade is set → use MOBILE_FADE_WIDTH (150px)
 * - Otherwise → use the value from data-fade
 */
function resolveFade(wrapper) {
  const raw = 'fade' in wrapper.dataset
    ? wrapper.dataset.fade   // data-fade="" → "", data-fade="120px" → "120px"
    : DEFAULTS.fade;         // attribute not present → use default

  if (!raw) return '';       // empty/disabled

  const isMobile = window.innerWidth <= MOBILE_BREAKPOINT;
  return isMobile ? MOBILE_FADE_WIDTH : raw;
}

function initInstance(wrapper) {
  // Clamp speed to 1–10
  const rawSpeed = Math.min(10, Math.max(1, parseFloat(wrapper.dataset.speed) || DEFAULTS.speed));
  const direction = (wrapper.dataset.direction || DEFAULTS.direction) === 'right' ? 1 : -1;
  const duplicates = parseInt(wrapper.dataset.duplicates ?? DEFAULTS.duplicates, 10);
  const scrollSpeed = parseFloat(wrapper.dataset.parallax) || DEFAULTS.parallax;
  const fade = resolveFade(wrapper);

  // Map speed 1–10 linearly to DURATION_MAX–DURATION_MIN
  const t = (rawSpeed - 1) / 9;
  const baseDuration = DURATION_MAX + (DURATION_MIN - DURATION_MAX) * t;

  // ── Build DOM ─────────────────────────────────────────────────────────────
  //
  // Structure:
  //   [wrapper]     ← overflow:hidden
  //     [clip]      ← expanded width for parallax, overflow:hidden
  //       [scroll]  ← 100% wide, holds collection + clones
  //         [collection]  ← original items
  //         [collection]  ← clone(s)
  //
  // Fade mask is applied to wrapper.parentElement so it always covers
  // both edges regardless of internal parallax offsets.

  const collection = document.createElement('div');
  collection.style.cssText = 'display:flex;flex-shrink:0;';
  while (wrapper.firstChild) collection.appendChild(wrapper.firstChild);

  const scroll = document.createElement('div');
  scroll.style.cssText = 'display:flex;flex-shrink:0;width:100%;';
  scroll.appendChild(collection);

  for (let i = 0; i < duplicates; i++) {
    scroll.appendChild(collection.cloneNode(true));
  }

  const clip = document.createElement('div');
  clip.style.cssText = `display:flex;flex-shrink:0;overflow:hidden;margin-left:${-scrollSpeed}%;width:${100 + scrollSpeed * 2}%;`;
  clip.appendChild(scroll);

  wrapper.style.overflow = 'hidden';
  wrapper.appendChild(clip);

  // Apply fade mask on parent — sits outside the parallax system
  // so both left and right edges are always correctly covered
  const maskTarget = wrapper.parentElement;
  if (fade && maskTarget) {
    const mask = `linear-gradient(
      to right,
      transparent 0%,
      black ${fade},
      black calc(100% - ${fade}),
      transparent 100%
    )`;
    maskTarget.style.webkitMaskImage = mask;
    maskTarget.style.maskImage = mask;
  }
  // ─────────────────────────────────────────────────────────────────────────

  const scale = window.innerWidth < 479 ? 0.25 : window.innerWidth < 991 ? 0.5 : 1;
  const duration = baseDuration * (collection.offsetWidth / window.innerWidth) * scale;
  const items = scroll.querySelectorAll(':scope > div');

  const loop = window.gsap
    .to(items, { xPercent: -100, repeat: -1, duration, ease: 'linear' })
    .totalProgress(0.5);

  window.gsap.set(items, { xPercent: direction === 1 ? 100 : -100 });
  loop.timeScale(direction);
  loop.play();

  // Reverse direction while scrolling down, restore on scroll up
  window.ScrollTrigger.create({
    trigger: wrapper,
    start: 'top bottom',
    end: 'bottom top',
    onUpdate(self) {
      loop.timeScale(self.direction === 1 ? -direction : direction);
    },
  });

  // Horizontal parallax drift — animate clip so scroll stays unaffected
  const fromX = direction === -1 ? scrollSpeed : -scrollSpeed;
  window.gsap.fromTo(
    clip,
    { x: `${fromX}vw` },
    {
      x: `${-fromX}vw`,
      ease: 'none',
      scrollTrigger: {
        trigger: wrapper,
        start: '0% 100%',
        end: '100% 0%',
        scrub: true,
      },
    }
  );

  initializedWrappers.add(wrapper);
  logger.log('[Marquee] Initialized', { speed: rawSpeed, duration, direction, duplicates, scrollSpeed, fade });
}