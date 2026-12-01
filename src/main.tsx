import React, { Suspense } from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-ext-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-ext-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-ext-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/inter/latin-ext-700.css";
import "@fontsource/inter/latin-800.css";
import "@fontsource/inter/latin-ext-800.css";
import "@fontsource/plus-jakarta-sans/latin-500.css";
import "@fontsource/plus-jakarta-sans/latin-ext-500.css";
import "@fontsource/plus-jakarta-sans/latin-600.css";
import "@fontsource/plus-jakarta-sans/latin-ext-600.css";
import "@fontsource/plus-jakarta-sans/latin-700.css";
import "@fontsource/plus-jakarta-sans/latin-ext-700.css";
import "@fontsource/plus-jakarta-sans/latin-800.css";
import "@fontsource/plus-jakarta-sans/latin-ext-800.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-ext-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-ext-500.css";
import "@fontsource/jetbrains-mono/latin-600.css";
import "@fontsource/jetbrains-mono/latin-ext-600.css";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-ext-400.css";
import "@fontsource/dm-sans/latin-500.css";
import "@fontsource/dm-sans/latin-ext-500.css";
import "@fontsource/dm-sans/latin-600.css";
import "@fontsource/dm-sans/latin-ext-600.css";
import "@fontsource/dm-sans/latin-700.css";
import "@fontsource/dm-sans/latin-ext-700.css";
import "@fontsource/eb-garamond/latin-400.css";
import "@fontsource/eb-garamond/latin-ext-400.css";
import "@fontsource/eb-garamond/latin-600.css";
import "@fontsource/eb-garamond/latin-ext-600.css";
import "@fontsource/eb-garamond/latin-700.css";
import "@fontsource/eb-garamond/latin-ext-700.css";
import "./styles.css";
import "./styles/layout-shell.css";
import "./styles/layout-tables.css";
import "./styles/layout-overlays.css";

import AppErrorBoundary from "./components/AppErrorBoundary";
import { GlobalSidebar } from "./components/AdminSidebar";
import SessionTimeout from "./components/SessionTimeout";
import SvmsBootSplashPanel from "./components/SvmsBootSplashPanel";
import { AppRouter } from "./routes/RouteGuards";
import AppRoutes from "./routes/AppRoutes";

// Ensure no stale Service Worker caches frontend assets offline
if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister())))
    .catch(() => { });
}

const isEditableTarget = (target: EventTarget | null) => {
  const element =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;
  if (!element) return false;
  return (
    element.matches("input, textarea, select, [contenteditable=\"true\"]") ||
    Boolean(element.closest("input, textarea, select, [contenteditable=\"true\"]"))
  );
};

document.addEventListener("selectstart", (event) => {
  if (!isEditableTarget(event.target)) event.preventDefault();
});

document.addEventListener(
  "dragstart",
  (event) => {
    if (isEditableTarget(event.target)) return;
    event.preventDefault();
  },
  { capture: true },
);

document.addEventListener("copy", (event) => {
  if (!isEditableTarget(event.target)) event.preventDefault();
});

document.addEventListener("keydown", (event) => {
  if (isEditableTarget(event.target)) return;
  if ((event.ctrlKey || event.metaKey) && ["a", "c"].includes(event.key.toLowerCase())) {
    event.preventDefault();
  }
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppRouter>
      <SessionTimeout />
      <AppErrorBoundary>
        <Suspense fallback={<SvmsBootSplashPanel statusLabel="Loading interface" progressPercent={92} />}>
          <GlobalSidebar />
          <AppRoutes />
        </Suspense>
      </AppErrorBoundary>
    </AppRouter>
  </React.StrictMode>,
);
