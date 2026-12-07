// Dev only: when the page is opened in a plain browser (not inside Tauri), stub the Tauri
// internals so the UI still renders for debugging. Window calls do nothing and nothing is saved.
// Must be imported before anything that touches @tauri-apps/api.
if (import.meta.env.DEV && !(window as any).__TAURI_INTERNALS__) {
  (window as any).__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
    invoke: async () => null,
    transformCallback: () => 0,
    unregisterCallback: () => {},
  };
  (window as any).__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
}
export {};
