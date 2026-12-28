/**
 * src/app/settings.ts reads the window when it is loaded, and the unit tests have none. This gives the little it asks
 * for, loads it and takes it away again, because ELK would mistake it for a browser.
 */
const page = globalThis as Record<string, unknown>;
page.window = { matchMedia: () => ({ matches: false, addEventListener: () => {} }) };
page.document = { documentElement: { classList: { toggle: () => {} }, dataset: {} } };
// Node has a localStorage of its own that warns when it is read.
Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => null }, configurable: true });
await import("@/app/settings");
delete page.window;
delete page.document;

export {};
