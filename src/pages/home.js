import { initAccordion } from '../components/accordion';
import { initCarousel, getCarouselInstance } from '../components/carousel';
import { initMarquee, cleanupMarquee } from '../components/marquee';
import { handleError } from '../utils/helpers';
import { logger } from '../utils/logger';

const cleanupFunctions = [];

/**
 * Waits for a carousel instance to be ready, then calls the callback with the Embla API.
 * @param {string|HTMLElement} selector - Element or CSS selector for the [data-carousel] root.
 * @param {(api: object) => void} callback
 * @param {number} [timeout=5000]
 */
function onCarouselReady(selector, callback, timeout = 5000) {
  const el = typeof selector === 'string' ? document.querySelector(selector) : selector;
  if (!el) return;

  const start = Date.now();

  const poll = () => {
    const api = getCarouselInstance(el);
    if (api) {
      callback(api);
      return;
    }
    if (Date.now() - start >= timeout) return;
    requestAnimationFrame(poll);
  };

  poll();
}

export async function initHomePage() {
  logger.log('🏠 Home page initialized');

  // Must run before initCarousel so the right attributes are read at init time
  setupHeroSliderForViewport();

  try {
    initCarousel();
    initAccordion();
    initMarquee();
  } catch (error) {
    handleError(error, 'Home Page Initialization');
  }

  initHeroSlider();
}

function setupHeroSliderForViewport() {
  const sliderEl = document.querySelector('#home-hero-slider');
  if (!sliderEl) return;

  if (window.matchMedia('(max-width: 767px)').matches) {
    sliderEl.removeAttribute('data-vertical');
    sliderEl.removeAttribute('data-center-bounds');
    sliderEl.removeAttribute('data-center');
    sliderEl.setAttribute('data-fade', '');
  }
}

// ─── Typing effect ────────────────────────────────────────────────────────────

/**
 * Advanced erase-then-type animation with natural rhythm, smart diffing.
 * @param {HTMLElement} element
 * @param {{ typeSpeed?: number, typeJitter?: number, eraseSpeed?: number, eraseJitter?: number, pauseAfterErase?: number }} opts
 */
function createTypingEffect(element, opts = {}) {
  const {
    typeSpeed = 65,
    typeJitter = 45,
    eraseSpeed = 28,
    eraseJitter = 18,
    pauseAfterErase = 120,
  } = opts;

  let timer = null;
  let currentText = element.textContent;

  function cancel() {
    clearTimeout(timer);
    timer = null;
  }

  function show(text) {
    element.textContent = text;
    currentText = text;
  }

  function charDelay(char, isErasing) {
    const base = isErasing ? eraseSpeed : typeSpeed;
    const jitter = isErasing ? eraseJitter : typeJitter;
    let extra = 0;
    if (!isErasing) {
      if (char === ',' || char === ';') extra = 90;
      else if (char === '.' || char === '!' || char === '?') extra = 180;
    }
    return base + Math.random() * jitter * 2 - jitter + extra;
  }

  function type(newText) {
    cancel();

    // Only erase back to the common prefix — skips re-typing unchanged characters
    const snapshot = currentText;
    let common = 0;
    while (
      common < snapshot.length &&
      common < newText.length &&
      snapshot[common] === newText[common]
    ) {
      common++;
    }

    const eraseStep = (len) => {
      show(snapshot.slice(0, len));
      if (len <= common) {
        timer = setTimeout(() => typeStep(common), pauseAfterErase);
        return;
      }
      timer = setTimeout(() => eraseStep(len - 1), charDelay(snapshot[len - 1], true));
    };

    const typeStep = (i) => {
      show(newText.slice(0, i));
      if (i < newText.length) {
        timer = setTimeout(() => typeStep(i + 1), charDelay(newText[i - 1], false));
      }
    };

    if (snapshot.length > common) {
      eraseStep(snapshot.length);
    } else {
      timer = setTimeout(() => typeStep(common), pauseAfterErase);
    }
  }

  return { type, cancel };
}

// ─── Hero slider ──────────────────────────────────────────────────────────────

function initHeroSlider() {
  const imgFrame = document.querySelector('#home-hero-slider-img-frame');
  const rotatingText = document.querySelector('#hero-rotating-text');
  const sliderEl = document.querySelector('#home-hero-slider');
  const isLoop = sliderEl?.hasAttribute('data-loop') ?? false;

  // Collect [data-slide-text] from each slide upfront
  const slideContainer = sliderEl?.querySelector('.carousel, [carousel]');
  const slideTexts = slideContainer
    ? Array.from(slideContainer.children).map((s) => s.getAttribute('data-slide-text') ?? '')
    : [];

  const typer = rotatingText ? createTypingEffect(rotatingText) : null;

  onCarouselReady('#home-hero-slider', (api) => {
    let revealTimer = null;
    // Tracks the last index we triggered effects for — prevents double-firing
    // when programmatic navigation (withEarlyEffects) already ran them before
    // the select event fires.
    let lastEffectedIndex = api.selectedScrollSnap();

    const snapCount = () => api.scrollSnapList().length;
    const currentSnap = () => api.selectedScrollSnap();

    function triggerSlideEffects(index) {
      if (index === lastEffectedIndex) return;
      lastEffectedIndex = index;

      if (imgFrame) {
        clearTimeout(revealTimer);
        imgFrame.classList.add('opacity-0');
        revealTimer = setTimeout(() => imgFrame.classList.remove('opacity-0'), 500);
      }

      if (typer) {
        typer.type(slideTexts[index] ?? '');
      }
    }

    /**
     * Wraps a navigation method so that both the img-frame fade and the
     * typing animation fire 100ms BEFORE the carousel actually scrolls.
     * getNextIndex receives the same args as the original method and must
     * return the index of the upcoming slide.
     */
    function withEarlyEffects(original, getNextIndex) {
      return function (...args) {
        triggerSlideEffects(getNextIndex(...args));
        setTimeout(() => original(...args), 100);
      };
    }

    api.scrollNext = withEarlyEffects(api.scrollNext.bind(api), () => {
      const c = currentSnap();
      const t = snapCount();
      return c + 1 < t ? c + 1 : isLoop ? 0 : c;
    });

    api.scrollPrev = withEarlyEffects(api.scrollPrev.bind(api), () => {
      const c = currentSnap();
      const t = snapCount();
      return c - 1 >= 0 ? c - 1 : isLoop ? t - 1 : c;
    });

    api.scrollTo = withEarlyEffects(api.scrollTo.bind(api), (index) =>
      Math.max(0, Math.min(index, snapCount() - 1))
    );

    // Type the first slide's text immediately on init
    if (typer && slideTexts[currentSnap()]) {
      typer.type(slideTexts[currentSnap()]);
    }

    const onSlideChange = () => {
      const fromIndex = api.previousScrollSnap();
      const toIndex = api.selectedScrollSnap();
      const total = api.scrollSnapList().length;
      logger.log(`Hero slide: ${fromIndex + 1} → ${toIndex + 1} / ${total}`);
      // Handles swipe/drag and any other navigation that bypasses the wrapped methods
      triggerSlideEffects(toIndex);
    };

    api.on('select', onSlideChange);

    cleanupFunctions.push(() => {
      api.off('select', onSlideChange);
      clearTimeout(revealTimer);
      if (typer) typer.cancel();
    });
  });
}

export function cleanupHomePage() {
  cleanupFunctions.forEach((cleanup) => {
    try {
      cleanup();
    } catch (error) {
      handleError(error, 'Home Page Cleanup');
    }
  });
  cleanupFunctions.length = 0;
}
