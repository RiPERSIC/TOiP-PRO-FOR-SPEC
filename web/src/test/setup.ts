import '@testing-library/jest-dom/vitest';
import { JSDOM } from 'jsdom';
// Node 25 exposes a native localStorage getter. Browser tests use jsdom's storage.
const storageWindow = new JSDOM('', {url:'https://toir.test/'}).window;
Object.defineProperty(globalThis, 'localStorage', {value:storageWindow.localStorage, configurable:true});
Object.defineProperty(globalThis, 'sessionStorage', {value:storageWindow.sessionStorage, configurable:true});
