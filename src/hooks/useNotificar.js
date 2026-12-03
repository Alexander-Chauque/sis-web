// Mensajes que se muestran arriba y desaparecen a los 5 segundos
// Uso: const notificar = useNotificar(); notificar("Se guardó.", "success");
import { createContext, useContext } from "react";

export const ContextoNotificar = createContext(() => {});

export const useNotificar = () => useContext(ContextoNotificar);
