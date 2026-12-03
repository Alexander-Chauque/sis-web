import { useCallback, useEffect, useState } from "react";

import { api, mensajeDeError } from "../services/api";

export function useCarga(ruta, parametros) {
  // Se pasa a texto para comparar los parámetros
  const clave = JSON.stringify(parametros || {});
  const [version, setVersion] = useState(0);
  // Sirve para saber si los datos son del pedido actual
  const pedido = `${ruta}|${clave}|${version}`;
  const [estado, setEstado] = useState({ datos: null, error: "", pedido: null });

  useEffect(() => {
    if (!ruta) return undefined;
    // Cancela el pedido anterior
    const control = new AbortController();
    api
      .get(ruta, { params: JSON.parse(clave), signal: control.signal })
      .then((respuesta) => setEstado({ datos: respuesta.data, error: "", pedido }))
      .catch((error) => {
        if (control.signal.aborted) return;
        setEstado((anterior) => ({ ...anterior, error: mensajeDeError(error), pedido }));
      });
    return () => control.abort();
  }, [ruta, clave, pedido]);

  const recargar = useCallback(() => setVersion((v) => v + 1), []);
  // Para cambiar los datos sin volver a pedirlos
  const setDatos = useCallback(
    (cambio) =>
      setEstado((anterior) => ({
        ...anterior,
        datos: typeof cambio === "function" ? cambio(anterior.datos) : cambio,
      })),
    [],
  );

  return {
    datos: estado.datos,
    error: estado.error,
    cargando: !!ruta && estado.pedido !== pedido,
    recargar,
    setDatos,
  };
}
