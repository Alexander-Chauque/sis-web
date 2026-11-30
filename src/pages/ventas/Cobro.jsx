// Registrar el pago de una comanda, como el modal de pago de Django:
// toda la cuenta, por productos (cada uno paga lo suyo) o un monto,
// con el método de pago y el vuelto si paga en efectivo.
// Se abre en el lugar (plano, listado o detalle) sin cambiar de pantalla.
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { Alerta, Campo, Modal } from "../../components/Comunes";
import { Icono } from "../../components/Icono";
import { useCarga } from "../../hooks/useCarga";
import { api, mensajeDeError } from "../../services/api";
import { dinero, montoValido, textoMonto } from "../../utils/formato";

const OPCIONES = [
  ["total", "Toda la cuenta", "receipt_long"],
  ["productos", "Por productos", "checklist"],
  ["parcial", "Un monto", "payments"],
];

// Los productos de la comanda con lo que falta pagar de cada uno (el mismo producto en
// dos renglones, por ejemplo con distinta nota, se suma)
function productosPendientes(items = []) {
  const porProducto = new Map();
  for (const item of items) {
    // Un producto que ya no está en el inventario no se puede elegir por separado
    if (!item.id) continue;
    const clave = `${item.tipo}-${item.id}`;
    const actual = porProducto.get(clave) || { clave, tipo: item.tipo, id: item.id, nombre: item.nombre, precio: Number(item.precio), cantidad: 0, pagado: 0 };
    actual.cantidad += item.cantidad;
    actual.pagado += item.pagado || 0;
    porProducto.set(clave, actual);
  }
  return [...porProducto.values()].map((p) => ({ ...p, pendientes: p.cantidad - p.pagado }));
}

// Lista con un contador por producto: cuántas unidades se pagan ahora
function ElegirProductos({ productos, elegidos, onCambiar }) {
  const cambiar = (p, n) => onCambiar({ ...elegidos, [p.clave]: Math.max(0, Math.min(p.pendientes, n)) });
  if (!productos.length) return <p className="cobro-productos-vacio">Cargando los productos...</p>;
  return (
    <ul className="cobro-productos">
      {productos.map((p) => {
        const n = elegidos[p.clave] || 0;
        const pagado = p.pendientes === 0;
        return (
          <li key={p.clave} className={`${n ? "elegido" : ""} ${pagado ? "pagado" : ""}`}>
            <button
              type="button"
              className="cobro-producto-tilde"
              disabled={pagado}
              aria-pressed={n > 0}
              aria-label={n ? `Quitar ${p.nombre}` : `Pagar todo ${p.nombre}`}
              onClick={() => cambiar(p, n ? 0 : p.pendientes)}
            >
              <Icono nombre={pagado ? "check_circle" : n ? "check_box" : "check_box_outline_blank"} />
            </button>
            <div className="cobro-producto-texto">
              <strong>{p.nombre}</strong>
              <small>
                {dinero(p.precio)} c/u ·{" "}
                {pagado ? "Ya pagado" : p.pagado ? `${p.pendientes} de ${p.cantidad} sin pagar` : `${p.cantidad} sin pagar`}
              </small>
            </div>
            {!pagado && (
              <div className="cobro-producto-contador" role="group" aria-label={`Cantidad de ${p.nombre}`}>
                <button type="button" aria-label="Uno menos" disabled={!n} onClick={() => cambiar(p, n - 1)}>
                  <Icono nombre="remove" />
                </button>
                <span aria-live="polite">{n}</span>
                <button type="button" aria-label="Uno más" disabled={n >= p.pendientes} onClick={() => cambiar(p, n + 1)}>
                  <Icono nombre="add" />
                </button>
              </div>
            )}
            <span className="cobro-producto-subtotal">{n ? dinero(p.precio * n) : ""}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function Cobro({ comanda, onCerrar }) {
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const metodos = useCarga("/comandas/metodos-pago/");
  const [tipo, setTipo] = useState("total");
  const [metodo, setMetodo] = useState("");
  const [monto, setMonto] = useState("");
  const [recibido, setRecibido] = useState("");
  const [elegidos, setElegidos] = useState({});
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  // Desde el listado o el plano no vienen los productos: se piden al elegir "Por productos"
  const detalle = useCarga(tipo === "productos" && !comanda.items ? `/comandas/${comanda.id_comanda}/` : null);
  const productos = productosPendientes(comanda.items || detalle.datos?.items);
  const deProductos = productos.reduce((suma, p) => suma + p.precio * (elegidos[p.clave] || 0), 0);

  const saldo = Number(comanda.saldo_pendiente ?? comanda.total_comanda);
  const elegido = (metodos.datos || []).find((m) => String(m.id) === metodo);
  const aCobrar = tipo === "parcial" ? Number(textoMonto(monto)) || 0 : tipo === "productos" ? deProductos : saldo;
  const conRecibido = elegido?.permite_cambio && recibido.trim() !== "";
  const vuelto = conRecibido ? Number(textoMonto(recibido)) - aCobrar : 0;

  const enviar = async () => {
    setError("");
    if (!metodo) return setError("Elegí el método de pago.");
    if (tipo === "parcial" && !montoValido(monto)) return setError("Ingresá un monto mayor a 0, con hasta 2 decimales.");
    if (tipo === "parcial" && aCobrar > saldo) return setError(`El monto no puede superar el saldo de ${dinero(saldo)}.`);
    if (tipo === "productos" && !deProductos) return setError("Elegí al menos un producto para cobrar.");
    if (conRecibido && vuelto < 0) return setError("El monto recibido no alcanza para cubrir lo que se cobra.");
    setEnviando(true);
    try {
      const { data } = await api.post(`/comandas/${comanda.id_comanda}/pago/`, {
        tipo_pago: tipo,
        metodo_pago: Number(metodo),
        monto: tipo === "parcial" ? textoMonto(monto) : undefined,
        // El monto lo calcula Django con el precio de cada producto
        productos:
          tipo === "productos"
            ? productos.filter((p) => elegidos[p.clave]).map((p) => ({ tipo: p.tipo, id: p.id, cantidad: elegidos[p.clave] }))
            : undefined,
        monto_recibido: conRecibido ? textoMonto(recibido) : undefined,
      });
      const restante = Number(data.saldo_pendiente);
      const textoVuelto = Number(data.vuelto) > 0 ? ` Vuelto a entregar: ${dinero(data.vuelto)}.` : "";
      const aviso =
        restante > 0
          ? `Pago de ${dinero(data.monto_cobrado)} registrado en la comanda #${comanda.id_comanda}. Saldo pendiente: ${dinero(restante)}.${textoVuelto}`
          : `Comanda #${comanda.id_comanda} pagada.${textoVuelto}`;
      // Al terminar de cobrar se imprime el comprobante y después se vuelve a esta pantalla
      navegar(`/comandas/${comanda.id_comanda}/comprobante?imprimir=1`, { state: { aviso, volver: pathname } });
    } catch (e) {
      setError(mensajeDeError(e));
      setEnviando(false);
    }
  };

  return (
    <Modal
      titulo="Registrar pago"
      subtitulo={`Comanda #${comanda.id_comanda}`}
      icono="payments"
      tono="exito"
      onCerrar={onCerrar}
      onEnviar={enviar}
      enviando={enviando}
      textoEnviar="Confirmar pago"
      iconoEnviar="check"
    >
      <Alerta>{error || metodos.error}</Alerta>
      <div className="cobro-saldo">
        <span>Saldo a pagar</span>
        <strong>{dinero(saldo)}</strong>
        {saldo < Number(comanda.total_comanda) && <small>Total de la comanda: {dinero(comanda.total_comanda)}</small>}
      </div>

      <fieldset className="mb-3">
        <legend className="form-label">¿Cuánto se paga ahora?</legend>
        <div className="cobro-opciones cobro-opciones-tres">
          {OPCIONES.map(([valor, nombre, icono]) => (
            <label key={valor} className={`cobro-opcion ${tipo === valor ? "elegida" : ""}`}>
              <input type="radio" name="tipo-pago" checked={tipo === valor} onChange={() => setTipo(valor)} />
              <Icono nombre={icono} />
              <span>{nombre}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {/* Cada uno paga lo suyo: se eligen los productos y el monto se calcula solo */}
      {tipo === "productos" && (
        <div className="mb-3">
          <Alerta>{detalle.error}</Alerta>
          <ElegirProductos productos={productos} elegidos={elegidos} onCambiar={setElegidos} />
          <div className="cobro-productos-total" aria-live="polite">
            <span>A cobrar ahora</span>
            <strong>{dinero(deProductos)}</strong>
          </div>
          {deProductos > saldo && <small className="cobro-vuelto falta">Lo elegido supera el saldo pendiente ({dinero(saldo)}).</small>}
        </div>
      )}

      <Campo id="metodo-pago" etiqueta="Método de pago *">
        <select id="metodo-pago" className="form-select" value={metodo} onChange={(e) => setMetodo(e.target.value)}>
          <option value="">{metodos.datos ? "Seleccione un método..." : "Cargando..."}</option>
          {(metodos.datos || []).map((m) => (
            <option key={m.id} value={m.id}>
              {m.nombre}
            </option>
          ))}
        </select>
      </Campo>

      {tipo === "parcial" && (
        <Campo
          id="monto-pago"
          etiqueta="¿Cuánto de la cuenta se paga ahora? *"
          prefijo="$"
          ayuda={
            Number(textoMonto(monto)) > 0 && Number(textoMonto(monto)) < saldo
              ? `Después de este pago quedan ${dinero(saldo - Number(textoMonto(monto)))} por pagar.`
              : "Una parte de la cuenta, sin decir qué productos. El resto queda pendiente en la comanda."
          }
        >
          <input id="monto-pago" className="form-control" inputMode="decimal" placeholder="Ej: 1500" value={monto} onChange={(e) => setMonto(e.target.value)} />
        </Campo>
      )}

      {/* Solo con métodos que permiten dar vuelto (por ejemplo, Efectivo) */}
      {elegido?.permite_cambio && (
        <>
          <Campo
            id="monto-recibido"
            etiqueta="¿Con cuánto paga el cliente? (opcional)"
            prefijo="$"
            className="mb-0"
            ayuda="Los billetes que te da. Sirve solo para calcular el vuelto."
          >
            <input
              id="monto-recibido"
              className="form-control"
              inputMode="decimal"
              placeholder="Ej: 10000"
              value={recibido}
              onChange={(e) => setRecibido(e.target.value)}
            />
          </Campo>
          {conRecibido && (
            <small className={`cobro-vuelto ${vuelto < 0 ? "falta" : ""}`} aria-live="polite">
              {vuelto < 0 ? `Faltan ${dinero(-vuelto)}` : `Vuelto a entregar: ${dinero(vuelto)}`}
            </small>
          )}
        </>
      )}
    </Modal>
  );
}
