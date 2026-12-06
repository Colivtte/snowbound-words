import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/fraunces/opsz-italic.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/app.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

const isNativeApp = Capacitor.isNativePlatform();

if (isNativeApp) {
  void CapApp.addListener("backButton", ({ canGoBack }) => {
    const hash = window.location.hash.replace(/^#\/?/, "");
    if (canGoBack && hash && hash !== "today") {
      window.history.back();
    } else {
      void CapApp.minimizeApp();
    }
  });
}

if (import.meta.env.PROD && !isNativeApp && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .then((reg) => reg.update().catch(() => null))
      .catch(() => null);
  });
}
