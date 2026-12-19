import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
// The first-visit tour would cover the page under test.
beforeEach(() => localStorage.setItem('gv-guide-seen', 'yes'));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
