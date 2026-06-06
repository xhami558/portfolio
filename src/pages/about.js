import { handleError } from '../utils/helpers';
import { logger } from '../utils/logger';

const cleanupFunctions = [];

export async function initAboutPage() {
  logger.log('About page initialized');

  try {
    // Page-specific initialization
  } catch (error) {
    handleError(error, 'About Page Initialization');
  }
}

export function cleanupAboutPage() {
  cleanupFunctions.forEach((cleanup) => {
    try {
      cleanup();
    } catch (error) {
      handleError(error, 'About Page Cleanup');
    }
  });
  cleanupFunctions.length = 0;
}
