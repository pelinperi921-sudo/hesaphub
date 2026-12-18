import { createRoot } from "react-dom/client";
import "../styles.css";
import "./admin.css";
import { AuthProvider, registerSW, configured, NotConfigured } from "../lib.jsx";
import Admin from "./Admin.jsx";

registerSW("/admin/sw.js");
createRoot(document.getElementById("root")).render(
  configured ? <AuthProvider><Admin /></AuthProvider> : <NotConfigured />
);
