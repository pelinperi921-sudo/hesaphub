import { createRoot } from "react-dom/client";
import "../styles.css";
import { AuthProvider, registerSW, configured, NotConfigured } from "../lib.jsx";
import App from "./App.jsx";

registerSW("/sw.js");
createRoot(document.getElementById("root")).render(
  configured ? <AuthProvider><App /></AuthProvider> : <NotConfigured />
);
