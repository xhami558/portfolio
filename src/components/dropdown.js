import { handleError } from '../utils/helpers';
import { logger } from '../utils/logger';

const initializedDropdowns = new WeakSet();
const openDropdowns = new Set();
let documentEventsBound = false;
let idCounter = 0;

function getDropdownParts(dropdown) {
  const head = dropdown.querySelector('[dropdown-head]');
  const body = dropdown.querySelector('[dropdown-body]');

  if (!head || !body) {
    return null;
  }

  return { head, body };
}

function setDropdownState(dropdown, isOpen) {
  const parts = getDropdownParts(dropdown);
  if (!parts) return;

  const { head, body } = parts;
  dropdown.setAttribute('dropdown', isOpen ? 'active' : 'not-active');
  head.setAttribute('aria-expanded', String(isOpen));
  body.hidden = !isOpen;

  if (isOpen) {
    openDropdowns.add(dropdown);
  } else {
    openDropdowns.delete(dropdown);
  }
}

function toggleDropdown(dropdown) {
  const isOpen = dropdown.getAttribute('dropdown') === 'active';
  setDropdownState(dropdown, !isOpen);
}

function bindDocumentEvents() {
  if (documentEventsBound) return;
  documentEventsBound = true;

  document.addEventListener('click', (event) => {
    openDropdowns.forEach((dropdown) => {
      if (dropdown.contains(event.target)) return;
      setDropdownState(dropdown, false);
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    openDropdowns.forEach((dropdown) => setDropdownState(dropdown, false));
  });
}

export function initDropdown() {
  try {
    const dropdowns = document.querySelectorAll('[dropdown]');
    if (!dropdowns.length) return;
    const supportsHover = window.matchMedia('(hover: hover)').matches;

    bindDocumentEvents();

    dropdowns.forEach((dropdown) => {
      if (initializedDropdowns.has(dropdown)) return;

      const parts = getDropdownParts(dropdown);
      if (!parts) {
        logger.warn('[Dropdown] Missing [dropdown-head] or [dropdown-body] inside:', dropdown);
        return;
      }

      initializedDropdowns.add(dropdown);
      const { head, body } = parts;
      const bodyId = body.id || `dropdown-body-${++idCounter}`;

      body.id = bodyId;
      head.setAttribute('role', 'button');
      head.setAttribute('tabindex', '0');
      head.setAttribute('aria-controls', bodyId);

      const startOpen = dropdown.getAttribute('dropdown') === 'active';
      setDropdownState(dropdown, startOpen);

      if (supportsHover) {
        dropdown.addEventListener('mouseenter', () => setDropdownState(dropdown, true));
        dropdown.addEventListener('mouseleave', () => setDropdownState(dropdown, false));
      } else {
        head.addEventListener('click', () => toggleDropdown(dropdown));
      }

      head.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        toggleDropdown(dropdown);
      });
    });

    logger.log(`⬇️ Dropdown ready (${dropdowns.length})`);
  } catch (error) {
    handleError(error, 'Dropdown Initialization');
  }
}
