import { handleError } from '../utils/helpers';
import { logger } from '../utils/logger';

const cleanupFunctions = [];

export async function initBlogTemplatePage() {
  logger.log('Blog template page initialized');

  try {
    // Page-specific initialization
  } catch (error) {
    handleError(error, 'Blog Template Page Initialization');
  }
}

export function cleanupBlogTemplatePage() {
  cleanupFunctions.forEach((cleanup) => {
    try {
      cleanup();
    } catch (error) {
      handleError(error, 'Blog Template Page Cleanup');
    }
  });
  cleanupFunctions.length = 0;
}
