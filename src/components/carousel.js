/**
 * Carousel Component (Shared Utility)
 * Lazy-loads the carousel library via jsDelivr and initializes sliders only when they approach the viewport.
 * Initialized globally from src/global/index.js.
 *
 * Quick start:
 * 1) Auto-initialized globally via src/global/index.js.
 * 2) Markup:
 *    <div data-carousel data-sync="hero-slider">
 *      <div carousel-wrapper>
 *        <div carousel>
 *          <div>Slide 1</div>
 *          <div>Slide 2</div>
 *          <div>Slide 3</div>
 *        </div>
 *      </div>
 *      <div carousel-btns>
 *        <button carousel-prev-btn type="button" class="btn" aria-label="Previous slide">Prev</button>
 *        <button carousel-next-btn type="button" class="btn" aria-label="Next slide">Next</button>
 *      </div>
 *      <!-- OR fallback: two generic [carousel-btn] inside [carousel-btns] (first = prev, second = next) -->
 *      <div carousel-dots></div>
 *      <div carousel-progress-bar><div class="carousel-progress-fill"></div></div>
 *    </div>
 * 3) Carousels with [data-carousel] load when they are near viewport.
 *
 * Options on [data-carousel]:
 * - data-align="start|center|end": slide alignment (default "start").
 * - data-center: shorthand for align="center".
 * - data-center-bounds: contain snaps when centered.
 * - data-click-center: click a slide to scroll into view.
 * - data-loop: loop slides.
 *   NOTE: data-loop is ignored by Embla when data-fade is active. Fade carousels
 *   loop visually via manual index wrapping in all nav handlers + a custom pointer
 *   swipe listener (since Embla drag is disabled in fade mode).
 * - data-no-drag: disable drag interaction.
 * - data-drag-free: allow free scrolling momentum but snap to nearest slide on release.
 *   - Uses a distance threshold (DRAG_THRESHOLD = 5% of scroll range) to decide
 *     whether to advance a slide or snap back. Raise to 0.1–0.15 if too sensitive.
 * - data-autoplay: auto-advance slides.
 * - data-autoplay-delay="4000": autoplay interval in ms (default 4000).
 * - data-autoplay-stop-on-interaction: stop autoplay after user interaction.
 * - data-vertical: scroll vertically (axis y). Viewport must have a fixed height via CSS.
 * - data-fade: fade between slides (disables Embla drag/loop; uses manual index wrapping
 *   and a custom swipe listener for touch/drag support including loop).
 * - data-effect="fade": alias for data-fade.
 * - data-carousel="fade": alias for data-fade.
 * - data-carousel="mobile": initialize only on mobile (<= 767px).
 * - data-carousel="tablet": initialize only on tablet/mobile (<= 991px).
 * - data-fade-duration="600": fade duration in ms (default 650).
 * - data-fade-ease="cubic-bezier(0.22, 1, 0.36, 1)": easing (default ease-out).
 * - data-slide-btn: add to any button to jump to a slide (order-based, or use data-slide-index="0" for explicit index).
 * - [carousel-dots] / .carousel-dots: auto-generate dot buttons (optional).
 * - data-sync="groupId": sync multiple sliders together.
 * - data-slide-classes: enable is-active/is-passed/is-upcoming/is-prev/is-next classes.
 * - data-carousel="marquee": continuous pixel-by-pixel scroll with no snapping or stops.
 *   - data-speed="80": scroll speed in px/s (default 80).
 *   - data-direction="reverse": scroll right-to-left instead of left-to-right.
 *   - data-pause-on-hover: pause scrolling while the pointer is over the carousel.
 *
 * Progress bar behaviour (when [carousel-progress-bar] is present):
 * - If data-autoplay is set: the fill animates from 0 → 100% over autoplayDelay ms,
 *   then the next slide is selected and the bar resets. This gives a "story reel" timer.
 * - If data-autoplay is NOT set: the fill reflects the selected slide index as a
 *   discrete percentage (e.g. slide 2 of 4 = 33%).
 */

import { handleError } from '../utils/helpers';
import { loadLibrary, isLibraryLoaded } from '../utils/jsdelivr';
import { logger } from '../utils/logger';

let carouselLibraryLoaded = false;
let loadPromise = null;
let pendingSliders = [];
const syncedSliderGroups = new Map();
const VIEWPORT_SELECTOR = '.carousel-wrapper, [carousel-wrapper]';
const CONTAINER_SELECTOR = '.carousel, [carousel]';
const BTNS_WRAPPER_SELECTOR = '[carousel-btns], .carousel-btns, .arrow-btns';
const PREV_BTN_SELECTOR = '[carousel-prev-btn], .carousel-btns .btn[aria-label="Previous slide"]';
const NEXT_BTN_SELECTOR = '[carousel-next-btn], .carousel-btns .btn[aria-label="Next slide"]';
const MOBILE_MAX_WIDTH = 767;
const TABLET_MAX_WIDTH = 991;
const MARQUEE_INIT_RETRY_DELAYS = [0, 120, 280, 600, 1200];

function getCarouselTokens(slider) {
  const attrValue = slider.getAttribute('data-carousel');
  if (!attrValue) return [];

  return attrValue
    .toLowerCase()
    .split(/[\s,|]+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function isFadeCarousel(slider) {
  return (
    slider.hasAttribute('data-fade') ||
    slider.getAttribute('data-effect') === 'fade' ||
    getCarouselTokens(slider).includes('fade')
  );
}

const ensureFadeCarouselAnimateStyles = (() => {
  let injected = false;
  const CSS_TEXT = `
[carousel-text-animate] {
  opacity: 0;
  transform: translateY(12px);
  transition: opacity 0.5s ease, transform 0.5s ease;
}

.is-active [carousel-text-animate] {
  opacity: 1;
  transform: translateY(0);
}

.is-active [carousel-text-animate]:nth-child(1) { transition-delay: 0.3s; }
.is-active [carousel-text-animate]:nth-child(2) { transition-delay: 0.45s; }
.is-active [carousel-text-animate]:nth-child(3) { transition-delay: 0.6s; }

[carousel-img-animate] {
  opacity: 0;
  transform: scale(0.95);
  transition: opacity 0.6s ease, transform 0.6s ease;
}

.is-active [carousel-img-animate] {
  opacity: 1;
  transform: scale(1);
  transition-delay: 0.2s;
}
`;
  return () => {
    if (injected || typeof document === 'undefined') return;
    injected = true;
    const style = document.createElement('style');
    style.setAttribute('data-carousel-fade-animate', 'true');
    style.textContent = CSS_TEXT;
    document.head.appendChild(style);
  };
})();

function shouldInitForViewport(slider) {
  const tokens = getCarouselTokens(slider);
  const onlyMobile = tokens.includes('mobile');
  const onlyTablet = tokens.includes('tablet');

  if (!onlyMobile && !onlyTablet) {
    return true;
  }

  if (typeof window === 'undefined') {
    return true;
  }

  if (onlyMobile) {
    return window.matchMedia(`(max-width: ${MOBILE_MAX_WIDTH}px)`).matches;
  }

  return window.matchMedia(`(max-width: ${TABLET_MAX_WIDTH}px)`).matches;
}

/**
 * Load carousel library from CDN
 */
async function loadCarouselLibrary() {
  if (carouselLibraryLoaded || isLibraryLoaded('embla')) {
    return Promise.resolve();
  }

  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = (async () => {
    try {
      await loadLibrary('embla', { loadCSS: false });

      if (typeof window.EmblaCarousel === 'undefined') {
        throw new Error('Carousel library failed to load');
      }

      carouselLibraryLoaded = true;

      if (pendingSliders.length > 0) {
        logger.log(`Initializing ${pendingSliders.length} pending carousel(s)...`);
        initializeCarousels(pendingSliders);
        pendingSliders = [];
      }

      return true;
    } catch (error) {
      handleError(error, 'Carousel Library Loader');
      loadPromise = null;
      throw error;
    }
  })();

  return loadPromise;
}

/**
 * Load and initialize a specific slider
 */
async function loadAndInitSlider(slider) {
  if (slider._carouselInitialized) return;

  if (getCarouselTokens(slider).includes('marquee')) {
    initializeMarqueeWithRetry(slider);
    return;
  }

  if (!carouselLibraryLoaded && !pendingSliders.includes(slider)) {
    pendingSliders.push(slider);
  }

  if (!carouselLibraryLoaded) {
    await loadCarouselLibrary();
  }

  if (carouselLibraryLoaded && !slider._carouselInitialized) {
    initializeCarousels([slider]);
  }
}

function initializeMarqueeWithRetry(slider, attempt = 0) {
  if (!slider || slider._carouselInitialized) return;
  if (!slider.isConnected) return;
  if (!shouldInitForViewport(slider)) return;

  if (slider._marqueeRetryTimer) {
    window.clearTimeout(slider._marqueeRetryTimer);
    slider._marqueeRetryTimer = null;
  }

  const marqueeCleanup = initMarquee(slider);
  if (Array.isArray(marqueeCleanup) && marqueeCleanup.length > 0) {
    slider._carouselInitialized = true;
    slider._carouselCleanup = marqueeCleanup;
    return;
  }

  if (attempt >= MARQUEE_INIT_RETRY_DELAYS.length - 1) {
    return;
  }

  const nextDelay = MARQUEE_INIT_RETRY_DELAYS[attempt + 1];
  slider._marqueeRetryTimer = window.setTimeout(() => {
    initializeMarqueeWithRetry(slider, attempt + 1);
  }, nextDelay);
}

/**
 * Initialize carousels
 */
export function initCarousel() {
  const sliders = document.querySelectorAll('[data-carousel]');
  if (!sliders.length) return;

  if (Array.from(sliders).some(isFadeCarousel)) {
    ensureFadeCarouselAnimateStyles();
  }

  logger.log(`⏳ Found ${sliders.length} carousel(s) - will load when visible...`);

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const slider = entry.target;
          if (!shouldInitForViewport(slider)) return;
          observer.unobserve(slider);
          slider.setAttribute('data-carousel-observed', 'true');
          loadAndInitSlider(slider);
        }
      });
    },
    {
      root: null,
      rootMargin: '200px',
      threshold: 0,
    }
  );

  sliders.forEach((slider) => {
    observer.observe(slider);
  });
}

/**
 * Initialize a continuous marquee (ticker) carousel.
 * Clones slides once for seamless looping, then drives position with rAF.
 * @param {HTMLElement} slider
 * @returns {Array<Function>} cleanup tasks
 */
function initMarquee(slider) {
  const container = slider.querySelector(CONTAINER_SELECTOR);
  if (!container) return [];

  const originalSlides = Array.from(container.children);
  if (!originalSlides.length) return [];

  const speedAttr = slider.getAttribute('data-speed');
  const speed = Number.isFinite(Number.parseInt(speedAttr, 10))
    ? Number.parseInt(speedAttr, 10)
    : 80;
  const reverse = slider.getAttribute('data-direction') === 'reverse';
  const pauseOnHover = slider.hasAttribute('data-pause-on-hover');

  const wrapper = slider.querySelector(VIEWPORT_SELECTOR) || slider;
  wrapper.style.overflow = 'hidden';
  container.style.display = 'flex';
  container.style.flexWrap = 'nowrap';
  container.style.willChange = 'transform';

  const originalSetWidth = container.scrollWidth;
  const viewportWidth = wrapper.clientWidth;
  if (originalSetWidth <= viewportWidth + 1) {
    container.style.transform = 'none';
    return [];
  }

  // Clone slides so the loop is seamless
  originalSlides.forEach((slide) => {
    const clone = slide.cloneNode(true);
    clone.setAttribute('aria-hidden', 'true');
    container.appendChild(clone);
  });

  // One set width = half of total scrollWidth (original + clones)
  let setWidth = container.scrollWidth / 2;

  let offset = 0;
  let paused = false;
  let lastTime = null;
  let rafId = null;

  function tick(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const delta = (timestamp - lastTime) / 1000;
    lastTime = timestamp;

    if (!paused && setWidth > 0) {
      offset += speed * delta;
      if (offset >= setWidth) offset -= setWidth;
      container.style.transform = `translateX(${reverse ? offset : -offset}px)`;
    }

    rafId = requestAnimationFrame(tick);
  }

  rafId = requestAnimationFrame(tick);

  const resizeHandler = () => {
    setWidth = container.scrollWidth / 2;
  };
  window.addEventListener('resize', resizeHandler);

  const cleanupTasks = [
    () => cancelAnimationFrame(rafId),
    () => window.removeEventListener('resize', resizeHandler),
  ];

  if (pauseOnHover) {
    const pauseHandler = () => {
      paused = true;
    };
    const resumeHandler = () => {
      paused = false;
      lastTime = null;
    };
    slider.addEventListener('mouseenter', pauseHandler);
    slider.addEventListener('mouseleave', resumeHandler);
    cleanupTasks.push(
      () => slider.removeEventListener('mouseenter', pauseHandler),
      () => slider.removeEventListener('mouseleave', resumeHandler)
    );
  }

  return cleanupTasks;
}

/**
 * Initialize specific carousel instances
 * @param {Array|NodeList} sliderList
 */
function initializeCarousels(sliderList) {
  if (!sliderList || !sliderList.length) return;

  sliderList.forEach((slider) => {
    if (slider._carouselInitialized) return;
    if (!shouldInitForViewport(slider)) return;

    const carouselRoot = slider.querySelector(VIEWPORT_SELECTOR) || slider;
    const carouselViewport = slider.querySelector(VIEWPORT_SELECTOR) || carouselRoot;
    const carouselContainer = slider.querySelector(CONTAINER_SELECTOR);

    if (!carouselViewport) {
      logger.warn('Carousel viewport not found in slider:', slider);
      return;
    }

    slider._carouselInitialized = true;

    const navButtonsWrapper = slider.querySelector(BTNS_WRAPPER_SELECTOR);
    const fallbackNavButtons = navButtonsWrapper
      ? Array.from(navButtonsWrapper.querySelectorAll('[carousel-btn], .arrow-btn, button'))
      : [];

    const explicitNextBtn =
      slider.querySelector('[slider-next-btn]') || slider.querySelector(NEXT_BTN_SELECTOR);
    const explicitPrevBtn =
      slider.querySelector('[slider-prev-btn]') || slider.querySelector(PREV_BTN_SELECTOR);

    const prevBtn = explicitPrevBtn || fallbackNavButtons[0] || null;
    let nextBtn =
      explicitNextBtn ||
      (fallbackNavButtons.length > 1 ? fallbackNavButtons[1] : fallbackNavButtons[0]) ||
      null;

    if (prevBtn && nextBtn && prevBtn === nextBtn) {
      nextBtn = null;
    }

    let slideButtons = [];
    const customProgressBar = slider.querySelector('[carousel-progress-bar]');
    const syncId = slider.getAttribute('data-sync');

    const centerMode = slider.hasAttribute('data-center');
    const centerBounds = slider.hasAttribute('data-center-bounds');
    const clickToCenter = slider.hasAttribute('data-click-center');
    const loopMode = slider.hasAttribute('data-loop');
    const disableDrag = slider.hasAttribute('data-no-drag');
    const dragFree = slider.hasAttribute('data-drag-free');
    const autoplayEnabled = slider.hasAttribute('data-autoplay');
    const autoplayStopOnInteraction = slider.hasAttribute('data-autoplay-stop-on-interaction');
    const fadeMode = isFadeCarousel(slider);
    const verticalMode = slider.hasAttribute('data-vertical');
    const slideClassesEnabled = slider.hasAttribute('data-slide-classes');
    const alignAttr = slider.getAttribute('data-align');
    const autoplayDelayAttr = slider.getAttribute('data-autoplay-delay');
    const autoplayDelay = Number.isFinite(Number.parseInt(autoplayDelayAttr, 10))
      ? Number.parseInt(autoplayDelayAttr, 10)
      : 8000;
    const fadeDurationAttr = slider.getAttribute('data-fade-duration');
    const fadeDuration = Number.isFinite(Number.parseInt(fadeDurationAttr, 10))
      ? Math.max(150, Number.parseInt(fadeDurationAttr, 10))
      : 650;
    const fadeEase = slider.getAttribute('data-fade-ease') || 'cubic-bezier(0.22, 1, 0.36, 1)';

    const carouselOptions = {
      align: alignAttr || (centerMode ? 'center' : 'start'),
      containScroll: centerMode && !centerBounds ? false : centerMode ? 'keepSnaps' : 'trimSnaps',
      // Disable Embla's clone-based loop for fade carousels. Embla loop works by
      // cloning slides and repositioning them with translate3d. applyFadeLayout()
      // resets transform to "none" and stacks all slides with position:absolute,
      // which destroys those clone offsets and causes blank slides when Embla
      // scrolls to a clone. Fade carousels achieve looping via manual modulo index
      // wrapping in every nav/autoplay handler, and a custom pointer swipe listener.
      loop: fadeMode ? false : loopMode,
      draggable: fadeMode ? false : !disableDrag,
      dragFree: fadeMode ? false : dragFree,
      axis: verticalMode ? 'y' : 'x',
    };

    let carouselApi = null;
    let autoplayTimer = null;
    const cleanupTasks = [];
    let scrollToIndex = () => { };
    let restartAutoplay = null;
    let lastButtonStateKey = null;

    // ─── Progress bar rAF state ───────────────────────────────────────────────
    let progressRafId = null;
    let progressStartTime = null;

    /**
     * Cancel any in-flight progress bar animation and optionally reset the fill.
     * @param {boolean} [reset=true] - whether to zero out the fill width
     */
    function cancelProgressBar(reset = true) {
      if (progressRafId !== null) {
        cancelAnimationFrame(progressRafId);
        progressRafId = null;
      }
      progressStartTime = null;
      if (reset && customProgressBar) {
        const fill = customProgressBar.querySelector('.carousel-progress-fill');
        if (fill) {
          fill.style.transition = 'none';
          fill.style.width = '0%';
        }
      }
    }

    /**
     * Start the progress bar rAF loop for the current slide.
     * The fill grows from 0 → 100% over `autoplayDelay` ms, then
     * advances the carousel to the next slide.
     */
    function startProgressBar() {
      if (!customProgressBar || !autoplayEnabled) return;
      const fill = customProgressBar.querySelector('.carousel-progress-fill');
      if (!fill) return;

      fill.style.transition = 'none';
      fill.style.width = '0%';

      // eslint-disable-next-line no-unused-expressions
      fill.offsetWidth;

      progressStartTime = null;

      function tick(timestamp) {
        if (progressStartTime === null) progressStartTime = timestamp;
        const elapsed = timestamp - progressStartTime;
        const progress = Math.min((elapsed / autoplayDelay) * 100, 100);

        fill.style.width = `${progress}%`;

        if (carouselApi) {
          const totalSlides = carouselApi.scrollSnapList().length;
          const currentIndex = carouselApi.selectedScrollSnap();
          customProgressBar.setAttribute('data-progress', Math.round(progress));
          customProgressBar.setAttribute('data-current-slide', currentIndex + 1);
          customProgressBar.setAttribute('data-total-slides', totalSlides);
        }

        if (progress < 100) {
          progressRafId = requestAnimationFrame(tick);
        } else {
          progressRafId = null;
          progressStartTime = null;
          if (carouselApi) {
            if (fadeMode) {
              const currentIndex = carouselApi.selectedScrollSnap();
              const totalSlides = carouselApi.scrollSnapList().length;
              const nextIndex = currentIndex + 1 >= totalSlides ? 0 : currentIndex + 1;
              scrollToIndex(nextIndex, true);
            } else if (carouselApi.canScrollNext()) {
              carouselApi.scrollNext();
            } else {
              carouselApi.scrollTo(0);
            }
          }
        }
      }

      progressRafId = requestAnimationFrame(tick);
    }

    /**
     * Update the progress bar for non-autoplay carousels.
     * Shows discrete percentage based on selected slide index.
     */
    function updateStaticProgressBar() {
      if (!customProgressBar || autoplayEnabled || !carouselApi) return;
      const fill = customProgressBar.querySelector('.carousel-progress-fill');
      if (!fill) return;

      const totalSlides = carouselApi.scrollSnapList().length;
      const currentIndex = carouselApi.selectedScrollSnap();
      const progress = totalSlides > 1 ? Math.round((currentIndex / (totalSlides - 1)) * 100) : 100;

      fill.style.width = `${progress}%`;
      customProgressBar.setAttribute('data-progress', progress);
      customProgressBar.setAttribute('data-current-slide', currentIndex + 1);
      customProgressBar.setAttribute('data-total-slides', totalSlides);
    }
    // ─────────────────────────────────────────────────────────────────────────

    function getSlides() {
      if (carouselContainer) {
        return Array.from(carouselContainer.children);
      }
      return Array.from(slider.querySelectorAll('.carousel-item'));
    }

    function applyFadeLayout() {
      if (!fadeMode || !carouselContainer) return;
      const slides = getSlides();
      if (!slides.length) return;
      const maxHeight = slides.reduce((max, slide) => Math.max(max, slide.offsetHeight), 0);
      carouselViewport.style.overflow = 'hidden';
      carouselContainer.style.position = 'relative';
      carouselContainer.style.display = 'block';
      carouselContainer.style.transform = 'none';
      carouselContainer.style.transition = 'none';
      if (maxHeight > 0) {
        carouselContainer.style.height = `${maxHeight}px`;
      }
      slides.forEach((slide) => {
        slide.style.position = 'absolute';
        slide.style.inset = '0';
        slide.style.width = '100%';
        slide.style.willChange = 'opacity';
        slide.style.transition = `opacity ${fadeDuration}ms ${fadeEase}`;
      });
    }

    function ensureDots() {
      const dotsContainer =
        slider.querySelector('[carousel-dots]') || slider.querySelector('.carousel-dots');

      const slides = getSlides();
      if (!slides.length) return;

      if (dotsContainer) {
        const existingDots = dotsContainer.querySelectorAll('[data-slide-btn]');

        if (existingDots.length > 0) {
          if (existingDots.length !== slides.length) {
            logger.warn(
              `Carousel has ${slides.length} slides but ${existingDots.length} dot buttons. Button count should match slide count.`
            );
          }
        } else {
          dotsContainer.innerHTML = '';
          const fragment = document.createDocumentFragment();
          slides.forEach((_, index) => {
            const dot = document.createElement('div');
            dot.type = 'button';
            dot.style.cursor = 'pointer';
            dot.className = 'carousel-dot';
            dot.setAttribute('data-slide-btn', '');
            dot.setAttribute('aria-label', `Go to slide ${index + 1}`);
            fragment.appendChild(dot);
          });
          dotsContainer.appendChild(fragment);
        }
      }

      slideButtons = Array.from(slider.querySelectorAll('[data-slide-btn]'));

      slideButtons.sort((a, b) => {
        const aIndex = a.hasAttribute('data-slide-index')
          ? Number.parseInt(a.getAttribute('data-slide-index'), 10)
          : null;
        const bIndex = b.hasAttribute('data-slide-index')
          ? Number.parseInt(b.getAttribute('data-slide-index'), 10)
          : null;

        if (aIndex !== null && bIndex !== null) {
          return aIndex - bIndex;
        }
        if (aIndex !== null) return -1;
        if (bIndex !== null) return 1;

        const position = a.compareDocumentPosition(b);
        return position & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
      });

      slideButtons = slideButtons.slice(0, slides.length);
    }

    function updateActiveSlides() {
      if (!carouselApi) return;
      const slides = getSlides();
      if (!slides.length) return;
      if (fadeMode) {
        if (!carouselContainer) {
          logger.warn('Fade mode requires a carousel container inside the slider.');
          return;
        }
        applyFadeLayout();
      }
      const activeIndex = carouselApi.selectedScrollSnap();
      slides.forEach((slide, index) => {
        Array.from(slide.classList).forEach((className) => {
          if (/^(upcoming|upcomming|passed)-\d+$/.test(className)) {
            slide.classList.remove(className);
          }
        });
        slide.classList.toggle('is-active', index === activeIndex);
        if (fadeMode) {
          slide.style.opacity = index === activeIndex ? '1' : '0';
          slide.style.zIndex = index === activeIndex ? '2' : '1';
          slide.style.pointerEvents = index === activeIndex ? 'auto' : 'none';
        }
        if (!slideClassesEnabled) return;
        slide.classList.toggle('is-passed', index < activeIndex);
        slide.classList.toggle('is-upcoming', index > activeIndex);
        slide.classList.toggle('is-prev', index === activeIndex - 1);
        slide.classList.toggle('is-next', index === activeIndex + 1);

        if (index > activeIndex) {
          const distance = index - activeIndex;
          slide.classList.add(`upcoming-${distance}`);
        } else if (index < activeIndex) {
          const distance = activeIndex - index;
          slide.classList.add(`passed-${distance}`);
        }
      });
      updateSlideButtons(activeIndex);
    }

    function updateSlideButtons(activeIndex) {
      if (!slideButtons.length) return;
      let activeButton = null;

      slideButtons.forEach((button, arrayIndex) => {
        const buttonIndex = button.hasAttribute('data-slide-index')
          ? Number.parseInt(button.getAttribute('data-slide-index'), 10)
          : arrayIndex;
        const isActive = buttonIndex === activeIndex;
        button.classList.toggle('is-active', isActive);
        if (isActive) {
          activeButton = button;
          button.setAttribute('aria-current', 'true');
        } else {
          button.removeAttribute('aria-current');
        }
      });

      keepActiveSlideButtonInView(activeButton);
    }

    function keepActiveSlideButtonInView(activeButton) {
      if (!activeButton) return;

      const scrollParent = findHorizontalScrollParent(activeButton);
      if (!scrollParent) return;

      const parentRect = scrollParent.getBoundingClientRect();
      const buttonRect = activeButton.getBoundingClientRect();
      const sidePadding = 8;
      const isOutOfView =
        buttonRect.left < parentRect.left + sidePadding ||
        buttonRect.right > parentRect.right - sidePadding;

      if (!isOutOfView) return;

      const parentCenter = parentRect.left + parentRect.width / 2;
      const buttonCenter = buttonRect.left + buttonRect.width / 2;
      const delta = buttonCenter - parentCenter;
      const targetScrollLeft = Math.max(
        0,
        Math.min(
          scrollParent.scrollWidth - scrollParent.clientWidth,
          scrollParent.scrollLeft + delta
        )
      );
      const reduceMotion =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      scrollParent.scrollTo({
        left: targetScrollLeft,
        behavior: reduceMotion ? 'auto' : 'smooth',
      });
    }

    function findHorizontalScrollParent(element) {
      let current = element.parentElement;
      while (current && current !== slider) {
        const styles = window.getComputedStyle(current);
        const overflowX = styles.overflowX;
        const hasOverflowingContent = current.scrollWidth > current.clientWidth + 1;
        const canScrollX =
          hasOverflowingContent &&
          (overflowX === 'auto' || overflowX === 'scroll' || overflowX === 'hidden');

        if (canScrollX) {
          return current;
        }
        current = current.parentElement;
      }

      return null;
    }

    function updateButtonStates() {
      if (!carouselApi) return;
      const canPrev = carouselApi.canScrollPrev();
      const canNext = carouselApi.canScrollNext();

      // Fade carousels use manual modulo wrapping so prev/next are always
      // available as long as there is more than one slide.
      const slides = getSlides();
      const effectiveCanPrev = fadeMode && slides.length > 1 ? true : canPrev;
      const effectiveCanNext = fadeMode && slides.length > 1 ? true : canNext;
      const bothDisabled = !effectiveCanPrev && !effectiveCanNext;

      const stateKey = JSON.stringify({
        effectiveCanPrev,
        effectiveCanNext,
        bothDisabled,
        hasNavWrapper: Boolean(navButtonsWrapper),
        hasPrev: Boolean(prevBtn),
        hasNext: Boolean(nextBtn),
      });

      if (stateKey === lastButtonStateKey) return;
      lastButtonStateKey = stateKey;

      if (navButtonsWrapper) {
        navButtonsWrapper.style.display = bothDisabled ? 'none' : '';
        navButtonsWrapper.setAttribute('aria-hidden', String(bothDisabled));
      }
      if (prevBtn) {
        prevBtn.style.pointerEvents = effectiveCanPrev ? 'auto' : 'none';
        prevBtn.style.opacity = effectiveCanPrev ? '1' : '0.5';
        prevBtn.style.display = bothDisabled ? 'none' : '';
        prevBtn.setAttribute('aria-disabled', String(!effectiveCanPrev));
      }
      if (nextBtn) {
        nextBtn.style.pointerEvents = effectiveCanNext ? 'auto' : 'none';
        nextBtn.style.opacity = effectiveCanNext ? '1' : '0.5';
        nextBtn.style.display = bothDisabled ? 'none' : '';
        nextBtn.setAttribute('aria-disabled', String(!effectiveCanNext));
      }
    }

    try {
      carouselApi = window.EmblaCarousel(carouselViewport, carouselOptions);

      carouselViewport._carousel = carouselApi;
      slider._carouselInstance = carouselApi;

      scrollToIndex = (index, jump = false) => {
        if (!carouselApi) return;
        carouselApi.scrollTo(index, jump);
      };

      ensureDots();

      const slides = getSlides();
      if (slideButtons.length !== slides.length && slideButtons.length > 0) {
        logger.warn(
          `Carousel has ${slides.length} slides but ${slideButtons.length} slide buttons. Button indices may not match slide indices.`
        );
      }

      updateButtonStates();
      updateActiveSlides();

      if (!autoplayEnabled) {
        updateStaticProgressBar();
      }

      // ─── Autoplay ───────────────────────────────────────────────────────────
      if (autoplayEnabled) {
        let autoplayIntervalId = null;

        const startAutoplay = () => {
          if (customProgressBar) {
            startProgressBar();
          } else {
            if (autoplayIntervalId) return;
            autoplayIntervalId = window.setInterval(() => {
              if (!carouselApi) return;
              if (fadeMode) {
                const currentIndex = carouselApi.selectedScrollSnap();
                const totalSlides = carouselApi.scrollSnapList().length;
                const nextIndex = currentIndex + 1 >= totalSlides ? 0 : currentIndex + 1;
                scrollToIndex(nextIndex, true);
                return;
              }
              if (carouselApi.canScrollNext()) {
                carouselApi.scrollNext();
              } else {
                carouselApi.scrollTo(0);
              }
            }, autoplayDelay);
          }
        };

        const stopAutoplay = () => {
          cancelProgressBar(true);
          if (autoplayIntervalId) {
            window.clearInterval(autoplayIntervalId);
            autoplayIntervalId = null;
          }
        };

        restartAutoplay = () => {
          if (autoplayStopOnInteraction) return;
          stopAutoplay();
          startAutoplay();
        };

        startAutoplay();

        if (autoplayStopOnInteraction) {
          const stopHandler = () => stopAutoplay();
          slider.addEventListener('pointerdown', stopHandler);
          slider.addEventListener('keydown', stopHandler);
          cleanupTasks.push(() => {
            slider.removeEventListener('pointerdown', stopHandler);
            slider.removeEventListener('keydown', stopHandler);
          });
        }

        cleanupTasks.push(() => stopAutoplay());
      }
      // ───────────────────────────────────────────────────────────────────────

      const onSelect = () => {
        updateButtonStates();
        updateActiveSlides();

        if (autoplayEnabled && customProgressBar) {
          cancelProgressBar(false);
          startProgressBar();
        } else if (autoplayEnabled && !customProgressBar && restartAutoplay) {
          restartAutoplay();
        } else if (!autoplayEnabled) {
          updateStaticProgressBar();
        }
      };

      const onScroll = () => {
        if (fadeMode) {
          applyFadeLayout();
        }
      };

      const onReInit = () => {
        ensureDots();
        updateButtonStates();
        updateActiveSlides();
        if (!autoplayEnabled) {
          updateStaticProgressBar();
        }
      };

      carouselApi.on('select', onSelect);
      carouselApi.on('scroll', onScroll);
      carouselApi.on('reInit', onReInit);

      cleanupTasks.push(() => {
        carouselApi.off('select', onSelect);
        carouselApi.off('scroll', onScroll);
        carouselApi.off('reInit', onReInit);
      });

      // ─── Custom swipe listener for fade carousels ──────────────────────────
      // Embla's built-in drag is disabled in fade mode (draggable: false) because
      // it conflicts with the absolute-position fade layout. We add our own
      // lightweight pointer swipe so users can still swipe between slides,
      // including wrapping from last → first and first → last when data-loop
      // is present.
      //
      // SWIPE_THRESHOLD (px): minimum horizontal movement to trigger a slide change.
      //   Lower (e.g. 20) → very sensitive.
      //   Higher (e.g. 80) → requires a bigger swipe.
      if (fadeMode) {
        const SWIPE_THRESHOLD = 50;
        let swipeStartX = null;
        let swipeStartY = null;
        let isSwiping = false;

        const onPointerDown = (e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          swipeStartX = e.clientX;
          swipeStartY = e.clientY;
          isSwiping = true;
        };

        const onPointerUp = (e) => {
          if (!isSwiping || swipeStartX === null) return;
          isSwiping = false;

          const deltaX = e.clientX - swipeStartX;
          const deltaY = e.clientY - swipeStartY;

          swipeStartX = null;
          swipeStartY = null;

          // Ignore if movement was more vertical than horizontal (page scroll)
          if (Math.abs(deltaY) > Math.abs(deltaX)) return;

          // Ignore if not far enough horizontally
          if (Math.abs(deltaX) < SWIPE_THRESHOLD) return;

          const currentIndex = carouselApi.selectedScrollSnap();
          const totalSlides = carouselApi.scrollSnapList().length;

          if (deltaX < 0) {
            // Swiped left → next slide, wraps to first if on last
            const nextIndex = loopMode
              ? (currentIndex + 1) % totalSlides
              : Math.min(currentIndex + 1, totalSlides - 1);
            scrollToIndex(nextIndex, true);
          } else {
            // Swiped right → previous slide, wraps to last if on first
            const prevIndex = loopMode
              ? (currentIndex - 1 + totalSlides) % totalSlides
              : Math.max(currentIndex - 1, 0);
            scrollToIndex(prevIndex, true);
          }

          if (restartAutoplay) restartAutoplay();
        };

        const onPointerCancel = () => {
          isSwiping = false;
          swipeStartX = null;
          swipeStartY = null;
        };

        carouselViewport.addEventListener('pointerdown', onPointerDown);
        carouselViewport.addEventListener('pointerup', onPointerUp);
        carouselViewport.addEventListener('pointercancel', onPointerCancel);

        cleanupTasks.push(() => {
          carouselViewport.removeEventListener('pointerdown', onPointerDown);
          carouselViewport.removeEventListener('pointerup', onPointerUp);
          carouselViewport.removeEventListener('pointercancel', onPointerCancel);
        });
      }
      // ──────────────────────────────────────────────────────────────────────

      // ─── Snap-after-free-drag ──────────────────────────────────────────────
      // When data-drag-free is enabled Embla scrolls freely with no snapping.
      // On pointerUp we measure how far the user dragged away from the current
      // snap point (as a 0–1 fraction of the full scroll range):
      //
      //   dragDelta > +DRAG_THRESHOLD  → advance one slide forward
      //   dragDelta < -DRAG_THRESHOLD  → advance one slide backward
      //   |dragDelta| <= DRAG_THRESHOLD → not far enough, snap back
      //
      // DRAG_THRESHOLD (fraction of scroll range, default 0.05 = 5%):
      //   Lower (e.g. 0.02) → very easy to advance, almost any touch moves it.
      //   Higher (e.g. 0.15) → requires a more deliberate drag distance.
      if (dragFree && !fadeMode) {
        const DRAG_THRESHOLD = 0.05;

        const snapAfterDrag = () => {
          if (!carouselApi) return;

          const snapList = carouselApi.scrollSnapList();
          const currentIndex = carouselApi.selectedScrollSnap();
          const lastIndex = snapList.length - 1;

          const progress = carouselApi.scrollProgress();
          const currentSnap = snapList[currentIndex];
          const dragDelta = progress - currentSnap;

          let targetIndex = currentIndex;

          if (dragDelta > DRAG_THRESHOLD) {
            targetIndex = loopMode
              ? (currentIndex + 1) % snapList.length
              : Math.min(currentIndex + 1, lastIndex);
          } else if (dragDelta < -DRAG_THRESHOLD) {
            targetIndex = loopMode
              ? (currentIndex - 1 + snapList.length) % snapList.length
              : Math.max(currentIndex - 1, 0);
          }

          carouselApi.scrollTo(targetIndex);
          if (restartAutoplay) restartAutoplay();
        };

        carouselApi.on('pointerUp', snapAfterDrag);
        cleanupTasks.push(() => carouselApi.off('pointerUp', snapAfterDrag));
      }
      // ──────────────────────────────────────────────────────────────────────

      const resizeHandler = () => {
        if (fadeMode) {
          applyFadeLayout();
        }
      };
      window.addEventListener('resize', resizeHandler);
      cleanupTasks.push(() => window.removeEventListener('resize', resizeHandler));

      if (nextBtn) {
        const nextHandler = () => {
          if (fadeMode) {
            const currentIndex = carouselApi.selectedScrollSnap();
            const totalSlides = carouselApi.scrollSnapList().length;
            const nextIndex = currentIndex + 1 >= totalSlides ? 0 : currentIndex + 1;
            scrollToIndex(nextIndex, true);
            return;
          }
          carouselApi.scrollNext();
          updateButtonStates();
          if (restartAutoplay) restartAutoplay();
        };
        nextBtn.addEventListener('click', nextHandler);
        nextBtn.setAttribute('aria-label', 'Next slide');
        nextBtn.setAttribute('role', 'button');
        cleanupTasks.push(() => nextBtn.removeEventListener('click', nextHandler));
      }

      if (prevBtn) {
        const prevHandler = () => {
          if (fadeMode) {
            const currentIndex = carouselApi.selectedScrollSnap();
            const totalSlides = carouselApi.scrollSnapList().length;
            const prevIndex = currentIndex - 1 < 0 ? totalSlides - 1 : currentIndex - 1;
            scrollToIndex(prevIndex, true);
            return;
          }
          carouselApi.scrollPrev();
          updateButtonStates();
          if (restartAutoplay) restartAutoplay();
        };
        prevBtn.addEventListener('click', prevHandler);
        prevBtn.setAttribute('aria-label', 'Previous slide');
        prevBtn.setAttribute('role', 'button');
        cleanupTasks.push(() => prevBtn.removeEventListener('click', prevHandler));
      }

      if (slideButtons.length) {
        slideButtons.forEach((button, index) => {
          const explicitIndex = button.hasAttribute('data-slide-index')
            ? Number.parseInt(button.getAttribute('data-slide-index'), 10)
            : index;

          const targetIndex = Math.max(0, Math.min(explicitIndex, slides.length - 1));

          const clickHandler = () => {
            scrollToIndex(targetIndex, fadeMode);
            if (restartAutoplay) {
              restartAutoplay();
            }
          };
          button.addEventListener('click', clickHandler);
          button.setAttribute('type', 'button');
          button.setAttribute('role', 'button');
          if (!button.hasAttribute('aria-label')) {
            button.setAttribute('aria-label', `Go to slide ${targetIndex + 1}`);
          }
          cleanupTasks.push(() => button.removeEventListener('click', clickHandler));
        });
      }

      if (clickToCenter) {
        const slides = getSlides();
        slides.forEach((slide, index) => {
          const slideHandler = () => scrollToIndex(index, fadeMode);
          slide.addEventListener('click', slideHandler);
          cleanupTasks.push(() => slide.removeEventListener('click', slideHandler));
        });
      }

      if (!slider._keyboardSetup) {
        const keyboardHandler = (event) => {
          const nextKey = verticalMode ? 'ArrowDown' : 'ArrowRight';
          const prevKey = verticalMode ? 'ArrowUp' : 'ArrowLeft';
          if (event.key === nextKey) {
            event.preventDefault();
            if (fadeMode) {
              const currentIndex = carouselApi.selectedScrollSnap();
              const totalSlides = carouselApi.scrollSnapList().length;
              const nextIndex = currentIndex + 1 >= totalSlides ? 0 : currentIndex + 1;
              scrollToIndex(nextIndex, true);
            } else {
              carouselApi.scrollNext();
            }
            if (restartAutoplay) restartAutoplay();
          } else if (event.key === prevKey) {
            event.preventDefault();
            if (fadeMode) {
              const currentIndex = carouselApi.selectedScrollSnap();
              const totalSlides = carouselApi.scrollSnapList().length;
              const prevIndex = currentIndex - 1 < 0 ? totalSlides - 1 : currentIndex - 1;
              scrollToIndex(prevIndex, true);
            } else {
              carouselApi.scrollPrev();
            }
            if (restartAutoplay) restartAutoplay();
          }
        };
        slider.addEventListener('keydown', keyboardHandler);
        slider.tabIndex = 0;
        slider.setAttribute('role', 'region');
        slider.setAttribute('aria-label', 'Carousel');
        slider._keyboardSetup = true;
        cleanupTasks.push(() => slider.removeEventListener('keydown', keyboardHandler));
      }

      registerSyncedSlider(syncId, carouselApi);

      slider._carouselCleanup = cleanupTasks;
    } catch (error) {
      handleError(error, 'Carousel Initialization');
    }
  });

  logger.log(`✅ ${sliderList.length} carousel(s) initialized`);
}

/**
 * Get carousel instance from slider or viewport
 * @param {string|HTMLElement} selector
 * @returns {Object|null}
 */
export function getCarouselInstance(selector) {
  const element = typeof selector === 'string' ? document.querySelector(selector) : selector;
  if (!element) return null;
  return (
    element._carouselInstance ||
    element._carousel ||
    element.querySelector?.(VIEWPORT_SELECTOR)?._carousel ||
    null
  );
}

/**
 * Destroy all carousel instances
 */
export function destroyCarousels() {
  document.querySelectorAll('[data-carousel]').forEach((slider) => {
    if (slider._marqueeRetryTimer) {
      window.clearTimeout(slider._marqueeRetryTimer);
      slider._marqueeRetryTimer = null;
    }

    if (Array.isArray(slider._carouselCleanup)) {
      slider._carouselCleanup.forEach((cleanup) => {
        try {
          cleanup();
        } catch (error) {
          handleError(error, 'Carousel Cleanup');
        }
      });
      slider._carouselCleanup = null;
    }

    const carouselApi =
      slider._carouselInstance || slider.querySelector?.(VIEWPORT_SELECTOR)?._carousel || null;

    if (carouselApi) {
      carouselApi.destroy();
    }
  });

  syncedSliderGroups.clear();
}

/**
 * Register a carousel instance inside a sync group
 * @param {string|null} syncId
 * @param {Object} carouselApi
 */
function registerSyncedSlider(syncId, carouselApi) {
  if (!syncId || !carouselApi) return;

  if (!syncedSliderGroups.has(syncId)) {
    syncedSliderGroups.set(syncId, new Set());
  }

  const group = syncedSliderGroups.get(syncId);
  group.add(carouselApi);

  const syncHandler = () => {
    const targetIndex = carouselApi.selectedScrollSnap();
    group.forEach((otherCarousel) => {
      if (otherCarousel === carouselApi) return;
      otherCarousel.scrollTo(targetIndex);
    });
  };

  carouselApi.on('select', syncHandler);
  carouselApi.on('reInit', syncHandler);

  carouselApi.on('destroy', () => {
    carouselApi.off('select', syncHandler);
    carouselApi.off('reInit', syncHandler);
    group.delete(carouselApi);
    if (group.size === 0) {
      syncedSliderGroups.delete(syncId);
    }
  });
}