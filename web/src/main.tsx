import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { DesktopSetup } from "./components/DesktopSetup";
import { DesktopMaterial } from "./components/DesktopMaterial";
import "./styles/base.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {location.search === "?material" ? <DesktopMaterial /> : location.search === "?desktop" ? <DesktopSetup><App /></DesktopSetup> : <App />}
  </StrictMode>,
);
