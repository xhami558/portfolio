import { handleError } from '../utils/helpers';
import { logger } from '../utils/logger';

const cleanupFunctions = [];

export async function initServicesPage() {
  logger.log('Services page initialized');

  try {
    // Page-specific initialization
  } catch (error) {
    handleError(error, 'Services Page Initialization');
  }
}

export function cleanupServicesPage() {
  cleanupFunctions.forEach((cleanup) => {
    try {
      cleanup();
    } catch (error) {
      handleError(error, 'Services Page Cleanup');
    }
  });
  cleanupFunctions.length = 0;
}
