import { handleError } from '../utils/helpers';
import { logger } from '../utils/logger';

const cleanupFunctions = [];

export async function initServicesTemplatePage() {
  logger.log('Services template page initialized');

  try {
    // Page-specific initialization
  } catch (error) {
    handleError(error, 'Services Template Page Initialization');
  }
}

export function cleanupServicesTemplatePage() {
  cleanupFunctions.forEach((cleanup) => {
    try {
      cleanup();
    } catch (error) {
      handleError(error, 'Services Template Page Cleanup');
    }
  });
  cleanupFunctions.length = 0;
}
