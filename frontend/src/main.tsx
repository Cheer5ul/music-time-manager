import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import { ConfirmProvider } from "./confirm";
import "./i18n";
// Served from our own site: Google Fonts would get every visitor's IP address.
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./styles/globals.css";
import { App as NativeApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

// Android back button and back swipe: go back a screen, leave the app on the first one.
if (Capacitor.isNativePlatform())
  NativeApp.addListener("backButton", ({ canGoBack }) =>
    canGoBack ? window.history.back() : NativeApp.exitApp(),
  );

const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

const queryClient = new QueryClient({
  defaultOptions: {
    // gcTime covers the saved copy's lifetime, or restored data would be dropped right away.
    queries: { staleTime: 60000, refetchOnWindowFocus: false, gcTime: CACHE_MAX_AGE },
  },
});

/**
 * Tasks, projects and the session are saved on the device: the app opens at once with the last data while the
 * free-tier server wakes up, and shows it offline. Feed and tracks are left out: big, and stale fast.
 */
const persistOptions = {
  persister: createSyncStoragePersister({ storage: window.localStorage, key: "trackflow-cache" }),
  maxAge: CACHE_MAX_AGE,
  buster: "1",
  dehydrateOptions: {
    // Keep data from a failed refetch too: an offline run must not wipe the copy for the next one.
    shouldDehydrateQuery: (query: { queryKey: readonly unknown[]; state: { data: unknown } }) =>
      query.state.data !== undefined && ["auth", "me", "groups"].includes(String(query.queryKey[0])),
  },
};

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <BrowserRouter>
        <ConfirmProvider>
          <App />
        </ConfirmProvider>
      </BrowserRouter>
    </PersistQueryClientProvider>
  </React.StrictMode>,
);
