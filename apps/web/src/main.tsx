import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

if (import.meta.env.DEV && new URLSearchParams(window.location.search).has("cart")) {
  // Dev server only. The route loads by dynamic import, so a production build drops this branch
  // and the dev modules entirely.
  const slug = new URLSearchParams(window.location.search).get("cart") ?? "";
  void import("./dev/cart-route").then(({ mountCartRoute }) => mountCartRoute(root, slug));
} else {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
