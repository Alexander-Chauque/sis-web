import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap/dist/js/bootstrap.bundle.min.js";

import App from "./App";
import { ProveedorConfirmar } from "./components/Confirmar";
import { AuthProvider } from "./context/AuthContext";
import "./index.css";
import "./cardones.css";
import "./inicio.css";
// Acabado moderno de toda la web (va al final para pisar lo anterior)
import "./moderno.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ProveedorConfirmar>
          <App />
        </ProveedorConfirmar>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
