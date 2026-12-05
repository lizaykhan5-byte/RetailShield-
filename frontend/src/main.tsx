import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { applyTheme, getTheme } from "./theme";
import { installCopyGuard } from "./copyGuard";
import "./index.css";

applyTheme(getTheme());
installCopyGuard();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
