import '@testing-library/jest-dom';
import { TextDecoder, TextEncoder } from 'node:util';

const globalAny = globalThis as unknown as Record<string, unknown>;

// JSDOM environment lacks TextEncoder/TextDecoder; polyfill from Node.
if (typeof (globalThis as { TextEncoder?: unknown }).TextEncoder === 'undefined') {
  globalAny.TextEncoder = TextEncoder;
}
if (typeof (globalThis as { TextDecoder?: unknown }).TextDecoder === 'undefined') {
  globalAny.TextDecoder = TextDecoder;
}

// ResizeObserver polyfill for JSDOM
if (typeof (globalThis as { ResizeObserver?: unknown }).ResizeObserver === 'undefined') {
  class ResizeObserverPolyfill {
    callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalAny.ResizeObserver = ResizeObserverPolyfill as unknown as typeof ResizeObserver;
}

// scrollIntoView no-op polyfill for libraries expecting it in JSDOM
if (typeof (globalThis as { HTMLElement: typeof HTMLElement }).HTMLElement !== 'undefined') {
  const proto = (globalThis as { HTMLElement: typeof HTMLElement }).HTMLElement.prototype as unknown as Record<string, unknown>;
  if (typeof proto.scrollIntoView !== 'function') {
    proto.scrollIntoView = function () {} as unknown as () => void;
  }
}
