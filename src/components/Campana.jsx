// Campana de notificaciones con la cantidad sin leer
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { api } from "../services/api";
import { Icono } from "./Icono";

const EVENTO = "notificaciones-cambiaron";
// Se actualiza cada minuto
const CADA = 60000;

// Cuando se marcan como leídas, se actualiza el número
export const avisarCambioNotificaciones = () => window.dispatchEvent(new Event(EVENTO));

export function Campana() {
  const { pathname } = useLocation();
  const [sinLeer, setSinLeer] = useState(0);

  // También se actualiza al cambiar de pantalla
  useEffect(() => {
    let vigente = true;
    const consultar = () =>
      api
        .get("/notificaciones/sin-leer/")
        .then(({ data }) => vigente && setSinLeer(data.sin_leer))
        .catch(() => {
        });
    consultar();
    const reloj = setInterval(consultar, CADA);
    window.addEventListener(EVENTO, consultar);
    return () => {
      vigente = false;
      clearInterval(reloj);
      window.removeEventListener(EVENTO, consultar);
    };
  }, [pathname]);

  const texto = sinLeer ? `Notificaciones: ${sinLeer} sin leer` : "Notificaciones";
  return (
    <Link to="/notificaciones" className="campana-notificaciones" title={texto} aria-label={texto}>
      <Icono nombre="notifications" />
      {sinLeer > 0 && (
        <span className="campana-numero" aria-hidden="true">
          {sinLeer > 99 ? "99+" : sinLeer}
        </span>
      )}
    </Link>
  );
}
