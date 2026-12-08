import "./devStub";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { installTipPlacement } from "./lib/tooltips";

installTipPlacement();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
