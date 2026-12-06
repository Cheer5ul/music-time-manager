import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import { ConfirmProvider } from "./confirm";
import "./i18n";
import "./styles/globals.css";
import { App as NativeApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

// Android back button and back swipe: go back a screen, leave the app on the first one.
if (Capacitor.isNativePlatform())
  NativeApp.addListener("backButton", ({ canGoBack }) =>
    canGoBack ? window.history.back() : NativeApp.exitApp(),
  );

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 60000, refetchOnWindowFocus: false },
  },
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ConfirmProvider>
          <App />
        </ConfirmProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
