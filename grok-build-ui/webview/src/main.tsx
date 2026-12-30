import { createRoot } from "react-dom/client";
import { GrokBuildUiApp } from "./GrokBuildUiApp";
import "./global.css";
import "./app.css";
import "./composer.css";
import "./markdown.css";

const mount = document.getElementById("root");
if (mount !== null) {
  createRoot(mount).render(<GrokBuildUiApp />);
}