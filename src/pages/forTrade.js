import { initAccordion } from '../components/accordion';
import { initCarousel, getCarouselInstance } from '../components/carousel';
import { initMarquee, cleanupMarquee } from '../components/marquee';
import { handleError } from '../utils/helpers';
import { logger } from '../utils/logger';
import { appendElement } from '../utils/helpers';

const cleanupFunctions = [];

export async function initForTradePage() {
  logger.log('For Trade page initialized');

  try {
    appendElement('#equipment-list', '#equipment-contact-card');
    initCarousel();
    initAccordion();
    initMarquee();
  } catch (error) {
    handleError(error, 'For Trade Page Initialization');
  }
}

export function cleanupForTradePage() {
  cleanupFunctions.forEach((cleanup) => {
    try {
      cleanup();
    } catch (error) {
      handleError(error, 'For Trade Page Cleanup');
    }
  });
  cleanupFunctions.length = 0;
}
