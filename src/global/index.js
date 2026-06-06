/**
 * Global Code - Runs on Every Page
 * Add code here that should execute on all pages (navbar, footer, etc.)
 */

import { initLenis } from './lenis';
import { initNavbar, cleanupNavbar } from './navbar';
import { initFooter, cleanupFooter } from './footer';
import { handleGlobalAnimation, ensureGSAPLoaded } from '../components/gsap';
import { handleTheme } from '../functions/handleTheme';
import { logger } from '../utils/logger';
/**
 * Initialize all global components
 * This runs on every page before page-specific code
 */
export async function initGlobal() {
  logger.log('🌐 Initializing global components...');

  // Cleanup previous instances if re-initializing
  cleanupNavbar();
  cleanupFooter();
  // Initialize Lenis smooth scroll (should be first)
  initLenis();

  // Initialize navbar
  initNavbar();

  // Initialize footer
  initFooter();
  handleTheme();
  // Load GSAP first so all page code (tabs, home, etc.) has it available
  try {
    await ensureGSAPLoaded();
    logger.log('✅ GSAP and ScrollTrigger loaded globally');
    await new Promise((resolve) => setTimeout(resolve, 100));
    await handleGlobalAnimation();
  } catch (error) {
    logger.error('Error loading GSAP:', error);
  }

  // Add any other global initializations here
  // Example: Cookie consent, analytics, chat widgets, etc.
}

/**
 * Additional GSAP global animations
 * Custom animations that run globally
 */
