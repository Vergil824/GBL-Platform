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
