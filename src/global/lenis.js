import { logger } from '../utils/logger';

/**
 * Lenis Smooth Scroll
 * Premium smooth scroll library for buttery-smooth scrolling
 * Only runs on scroll devices (desktop with mouse/trackpad). Touch devices use native scroll.
 * Loads on init for scroll devices (desktop with mouse/trackpad)
 * Documentation: https://github.com/studio-freight/lenis
 */

let lenis = null;
let lenisLoaded = false;
let lenisImport = null;
let paginationRefreshScheduled = false;

/** True when we never load Lenis (touch devices); use native scroll only */
let useNativeScrollOnly = false;

function toReadableTargetLabel(value) {
  return value.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function getScrollToAriaLabel(target) {
  if (!target) return '';

  if (target === 'top') return 'Scroll to top';
  if (target === 'bottom') return 'Scroll to bottom';

  if (target.startsWith('#')) {
    const rawId = target.slice(1);
    const fallback = toReadableTargetLabel(rawId) || 'section';
    return `Scroll to ${fallback}`;
  }

  return `Scroll to ${toReadableTargetLabel(target)}`;
}

function applyScrollToAriaLabels() {
  const elements = document.querySelectorAll('[data-scroll-to]');
  if (!elements.length) return;

  elements.forEach((element) => {
    if (element.hasAttribute('aria-label') || element.hasAttribute('aria-labelledby')) return;
    const target = (element.getAttribute('data-scroll-to') || '').trim();
    if (!target) return;
    const label = getScrollToAriaLabel(target);
    if (!label) return;
    element.setAttribute('aria-label', label);
  });
}

/**
 * Detect if the device is a "scroll device" (mouse/trackpad) vs touch (mobile, tablet).
 * Lenis runs only on scroll devices; touch devices use native scroll.
 * @returns {boolean} true = desktop with precise pointer and hover (use Lenis)
 */
function isScrollDevice() {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

function getNavbarOffsetHeight(preferredSelector = '.nav') {
  const navbar =
    document.querySelector(preferredSelector) ||
    document.querySelector('.nav') ||
    document.querySelector('[data-navbar]') ||
    document.querySelector('header');

  if (!navbar) return 0;

  // Some nav implementations can report offsetHeight as 0 while still rendering.
  const rectHeight = Math.round(navbar.getBoundingClientRect().height || 0);
  const offsetHeight = Math.round(navbar.offsetHeight || 0);
  return Math.max(rectHeight, offsetHeight);
}

/**
 * Native scroll to element (used on touch devices and when Lenis is not available)
 */
function nativeScrollTo(target, offset = 0, behavior = 'smooth') {
  if (typeof window === 'undefined' || !target) return;
  const offsetPx = getNavbarOffsetHeight('.nav') + offset;
  const top = target.getBoundingClientRect().top + window.scrollY - offsetPx;
  window.scrollTo({ top, behavior });
}

/**
 * Schedule Lenis/ScrollTrigger refresh after DOM/layout changes.
 * Uses an RAF refresh plus an optional delayed follow-up for async insertions.
 * @param {number} followUpDelayMs - Delay for optional second refresh.
 */
export function scheduleScrollRefresh(followUpDelayMs = 500) {
  if (paginationRefreshScheduled) return;
  paginationRefreshScheduled = true;

  const refresh = () => {
    if (lenis?.resize) lenis.resize();
    if (window.ScrollTrigger?.refresh) window.ScrollTrigger.refresh();
  };

  requestAnimationFrame(() => {
    paginationRefreshScheduled = false;
    refresh();
  });

  if (followUpDelayMs > 0) {
    setTimeout(refresh, followUpDelayMs);
  }

  logger.log('✅ Lenis Refresh Scheduled');
}

/**
 * Set up anchor and data-scroll-to handlers using native scroll (for touch devices)
 */
function initNativeScrollHandlers() {
  // Anchor links: smooth scroll to #section
  document.addEventListener(
    'click',
    (e) => {
      const anchor = e.target.closest('a[href^="#"]');
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (href === '#' || href === '#!') return;
      const target = document.querySelector(href);
      if (target) {
        e.preventDefault();
        nativeScrollTo(target, 0);
      }
    },
    { passive: false }
  );

  // data-scroll-to buttons
  document.addEventListener(
    'click',
    (e) => {
      const button = e.target.closest('[data-scroll-to]');
      if (!button) return;
      e.preventDefault();
      const target = button.getAttribute('data-scroll-to');
      if (target === 'top') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (target === 'bottom') {
        window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
      } else if (target.startsWith('#')) {
        const element = document.querySelector(target);
        if (element) nativeScrollTo(element, 0);
      }
    },
    { passive: false }
  );

  // Pagination / layout changes: refresh ScrollTrigger only
  document.addEventListener('click', (e) => {
    const target = e.target;
    if (!target) return;
    const shouldRefresh = target.closest('.w-pagination-next') || target.closest('.w-radio');
    if (!shouldRefresh) return;
    scheduleScrollRefresh(150);
  });
}

/**
 * Scroll to an element using Lenis if ready, native scroll otherwise.
 * Shared by both the eager click handlers and the hash logic.
 */
function scrollToElement(element, { useNav = '.nav' } = {}) {
  const offset = getNavbarOffsetHeight(useNav);
  logger.log('[Lenis] navbar offsetHeight:', offset, 'selector:', useNav);
  if (lenis) {
    lenis.scrollTo(element, { offset: -offset, duration: 1.2 });
  } else {
    nativeScrollTo(element, 0);
  }
}

/**
 * Extract a same-page hash from an anchor's href.
 * Handles both "#section" and Webflow-style "/page-slug#section" hrefs.
 * Returns the hash string (e.g. "#section") or null if not a same-page anchor.
 */
function getSamePageHash(anchor) {
  const href = anchor.getAttribute('href') || '';
  if (!href || href === '#' || href === '#!') return null;
  if (href.startsWith('#')) return href;
  try {
    const url = new URL(href, window.location.href);
    if (url.pathname === window.location.pathname && url.hash) return url.hash;
  } catch {}
  return null;
}

/**
 * Register anchor + data-scroll-to click handlers eagerly so the first click
 * is never lost while Lenis is still loading asynchronously.
 */
function initScrollClickHandlers() {
  document.addEventListener(
    'click',
    (e) => {
      const anchor = e.target.closest('a[href]');
      if (!anchor) return;
      const hash = getSamePageHash(anchor);
      if (!hash) return;
      const target = document.querySelector(hash);
      if (!target) return;
      e.preventDefault();
      history.pushState(null, '', hash);
      scrollToElement(target, { useNav: '.nav' });
    },
    { passive: false }
  );

  document.addEventListener(
    'click',
    (e) => {
      const button = e.target.closest('[data-scroll-to]');
      if (!button) return;
      e.preventDefault();
      const target = button.getAttribute('data-scroll-to');
      if (target === 'top') {
        lenis
          ? lenis.scrollTo(0, { duration: 1.2 })
          : window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (target === 'bottom') {
        lenis
          ? lenis.scrollTo(document.body.scrollHeight, { duration: 1.5 })
          : window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
      } else if (target.startsWith('#')) {
        const element = document.querySelector(target);
        if (element) {
          history.pushState(null, '', target);
          scrollToElement(element, { useNav: '[data-navbar]' });
        }
      }
    },
    { passive: false }
  );
}

/**
 * Create the Lenis instance and start the RAF loop (scroll devices only)
 */
async function actuallyInitLenis() {
  if (lenisLoaded) return;
  lenisLoaded = true;

  try {
    // Dynamically import Lenis only when needed
    const { default: Lenis } = await import('@studio-freight/lenis');
    logger.log('🎯 Lenis smooth scroll loading...');

    // Create Lenis instance with optimized configuration
    lenis = new Lenis({
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      smoothWheel: true,
      wheelMultiplier: 1,
      smoothTouch: false,
      touchMultiplier: 2,
      infinite: false,
      autoResize: true,
      lerp: 0.1,
    });

    // RAF loop for Lenis
    function raf(time) {
      lenis.raf(time);
      requestAnimationFrame(raf);
    }

    requestAnimationFrame(raf);

    logger.log('✅ Lenis smooth scroll ready');

    document.addEventListener('click', (e) => {
      const target = e.target;
      if (!target) return;
      const shouldRefresh = target.closest('.w-pagination-wrapper') || target.closest('.w-radio');
      if (!shouldRefresh) return;
      scheduleScrollRefresh(500);
    });
  } catch (error) {
    logger.error('Error loading Lenis:', error);
  }
}

/**
 * Initialize Lenis on page load (scroll devices only).
 * On touch devices (mobile, tablet), uses native scroll and never loads Lenis.
 */
export function initLenis() {
  if (lenisImport) return; // Already set up

  // Bail out inside the Webflow designer / editor
  if (
    typeof window !== 'undefined' &&
    (window.__WF_DESIGNER__ || (window.Webflow?.env && window.Webflow.env('editor')))
  ) {
    logger.log('🔧 Webflow editor detected — Lenis disabled');
    return;
  }

  applyScrollToAriaLabels();

  if (!isScrollDevice()) {
    useNativeScrollOnly = true;
    logger.log('📱 Touch device detected — using native scroll (Lenis disabled)');
    initNativeScrollHandlers();
    lenisImport = true;
    return;
  }

  // Handlers fall back to native scroll until the async import finishes
  initScrollClickHandlers();
  actuallyInitLenis();

  lenisImport = true;
}

/**
 * Get the Lenis instance
 * @returns {Lenis} The Lenis instance
 */
export function getLenis() {
  return lenis;
}

/**
 * Scroll to a specific element
 * @param {string|HTMLElement} target - The target element or selector
 * @param {Object} options - Lenis scroll options
 */
export function scrollTo(target, options = {}) {
  if (!lenis) {
    logger.warn('Lenis is not initialized');
    return;
  }

  const element = typeof target === 'string' ? document.querySelector(target) : target;

  if (element) {
    const navbar = document.querySelector('[data-navbar]');
    const defaultOffset = navbar ? -navbar.offsetHeight : 0;

    lenis.scrollTo(element, {
      offset: defaultOffset,
      duration: 1.2,
      ...options,
    });
  }
}

/**
 * Scroll to top
 */
export function scrollToTop() {
  if (!lenis) {
    logger.warn('Lenis is not initialized');
    return;
  }
  lenis.scrollTo(0, { duration: 1.2 });
}

/**
 * Scroll to bottom
 */
export function scrollToBottom() {
  if (!lenis) {
    logger.warn('Lenis is not initialized');
    return;
  }
  lenis.scrollTo(document.body.scrollHeight, { duration: 1.5 });
}

/**
 * Stop/Start Lenis
 * Useful for modals or when you need to disable scrolling
 */
export function stopLenis() {
  if (lenis) lenis.stop();
}

export function startLenis() {
  if (lenis) lenis.start();
}

/**
 * Scroll to the current URL hash, offset-aware.
 * Called after full page load so layout is stable.
 */
function handleUrlHash() {
  const hash = window.location.hash;
  if (!hash || hash === '#' || hash === '#!') return;

  const target = document.querySelector(hash);
  if (!target) {
    logger.warn(`[Lenis] Element not found for hash: ${hash}`);
    return;
  }

  scrollToElement(target, { useNav: '.nav' });
  logger.log(`[Lenis] Scrolled to hash: ${hash}`);
}

/**
 * Initialize URL hash handling
 * Should be called on page load
 */
export function initUrlHash() {
  // Wait for full load so images/fonts are in place and getBoundingClientRect is accurate.
  if (document.readyState === 'complete') {
    handleUrlHash();
  } else {
    window.addEventListener('load', handleUrlHash, { once: true });
  }

  // Handle hash changes from back/forward navigation or hashchange events
  window.addEventListener('hashchange', handleUrlHash);
}
