// Tomar un pedido nuevo o cambiar los productos de una comanda abierta
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { Cargando } from "../../components/Cargando";
import { Alerta, Encabezado } from "../../components/Comunes";
import { Notificar } from "../../components/Mensajes";
import { Cobro } from "./Cobro";
import { Icono } from "../../components/Icono";
import { useAuth } from "../../context/AuthContext";
import { useCarga } from "../../hooks/useCarga";
import { useConfirmar } from "../../hooks/useConfirmar";
import { api, mensajeDeError } from "../../services/api";
import { dinero, normalizar } from "../../utils/formato";
import { ELEMENTOS, MESAS, PILARES, PROPORCION, posicion, ZONAS } from "./planoSalon";

const MAXIMO = 999;
const clave = (item) => `${item.tipo}-${item.id}`;

// Notas rápidas por tipo de producto; las opuestas se reemplazan entre sí
const NOTAS = {
  plato: ["sin sal", "sin cebolla", "bien cocido", "jugoso", "sin picante"],
  bebida: ["sin hielo", "con hielo", "natural", "con limón"],
};
const OPUESTAS = { "sin hielo": "con hielo", "con hielo": "sin hielo", "bien cocido": "jugoso", jugoso: "bien cocido" };
const partesNota = (texto) =>
  texto
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
const tieneNota = (texto, nota) => partesNota(texto).some((p) => p.toLowerCase() === nota);

function alternarNota(texto, nota) {
  let lista = partesNota(texto);
  if (tieneNota(texto, nota)) {
    lista = lista.filter((p) => p.toLowerCase() !== nota);
  } else {
    const opuesta = OPUESTAS[nota];
    if (opuesta) lista = lista.filter((p) => p.toLowerCase() !== opuesta);
    lista.push(nota);
  }
  return lista.join(", ").slice(0, 120);
}

// Cada línea del carrito tiene su propia clave: el mismo producto puede ir en dos líneas con notas distintas
let siguienteLinea = 1;
const nuevaLinea = (datos) => ({ ...datos, linea: siguienteLinea++ });

// Lo que se sumó al editar, para el ticket: las cantidades nuevas de cada producto con su nota.
// Si además se quitó o se bajó algo, devuelve [] y se imprime la comanda entera (modificada),
// para que la cocina se entere también de lo que ya no va. Igual que en Django.
function lineasAgregadas(antes, despues) {
  const claveLinea = (i) => `${i.tipo}|${i.id ?? i.nombre}|${(i.observacion || "").trim()}`;
  const sumar = (items) =>
    items.reduce((suma, i) => {
      suma[claveLinea(i)] = (suma[claveLinea(i)] || 0) + i.cantidad;
      return suma;
    }, {});
  const previas = sumar(antes);
  const nuevas = sumar(despues);
  if (Object.entries(previas).some(([k, cantidad]) => (nuevas[k] || 0) < cantidad)) return [];
  return Object.entries(nuevas)
    .filter(([k, cantidad]) => cantidad > (previas[k] || 0))
    .map(([k, cantidad]) => ({ ...despues.find((i) => claveLinea(i) === k), cantidad: cantidad - (previas[k] || 0) }));
}

const iniciales = (nombre = "") =>
  nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

// Celular del mozo: menos de 700px de ancho. Solo cambia cómo se ve, no lo que hace.
const CELULAR = "(max-width: 699px)";
function useEsCelular() {
  return useSyncExternalStore(
    (avisar) => {
      const consulta = window.matchMedia(CELULAR);
      consulta.addEventListener("change", avisar);
      return () => consulta.removeEventListener("change", avisar);
    },
    () => window.matchMedia(CELULAR).matches,
  );
}

// Mozos: un botón por mozo, se elige con un toque
function ElegirMozo({ mozos, elegido, onElegir }) {
  if (!mozos) return <Cargando />;
  return (
    <fieldset className="elegir-mozo">
      <legend className="form-label">Mozo</legend>
      <div className="mozos-opciones">
        {mozos.map((m) => (
          <label key={m.id} className="mozo-opcion" title={m.cargo}>
            <input type="radio" name="mozo" value={m.id} checked={String(m.id) === String(elegido)} onChange={() => onElegir(String(m.id))} />
            <span className="mozo-iniciales" aria-hidden="true">
              {iniciales(m.nombre)}
            </span>
            {m.nombre}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
const PESTANAS = [
  { valor: "todos", texto: "Todos" },
  { valor: "plato", texto: "Platos", icono: "restaurant" },
  { valor: "bebida", texto: "Bebidas", icono: "local_drink" },
];

export default function FormularioComanda() {
  const { id } = useParams();
  const productos = useCarga("/comandas/productos/");
  const mesas = useCarga("/mesas/");
  const comanda = useCarga(id ? `/comandas/${id}/` : null);
  const mozos = useCarga("/comandas/mozos/");
  // Comandas abiertas: para el panel de las mesas con pedido, la espera y "Tus mesas"
  const abiertas = useCarga("/comandas/", { abiertas: "1" });
  const recargarPlano = () => {
    mesas.recargar();
    abiertas.recargar();
  };

  if (productos.cargando || comanda.cargando) return <Cargando />;
  const error = productos.error || comanda.error;
  if (error) return <Alerta>{error}</Alerta>;
  if (comanda.datos && !comanda.datos.esta_abierta) {
    return <Alerta tipo="warning">La comanda #{id} está cerrada: no se puede editar.</Alerta>;
  }
  // El editor se crea recién con los datos cargados: así arranca con lo que ya tenía la comanda
  return <Editor id={id} productos={productos.datos} mesas={mesas} comanda={comanda.datos} mozos={mozos} abiertas={abiertas.datos} onCambioPlano={recargarPlano} />;
}

// Tarjeta con título e ícono, como las de la pantalla de comandas de Django
function Tarjeta({ icono, paso, titulo, extra, children, className = "" }) {
  return (
    <section className={`tarjeta-comanda ${className}`}>
      <div className="tarjeta-comanda-titulo">
        {paso ? (
          <span className="paso-numero" aria-hidden="true">
            {paso}
          </span>
        ) : (
          <Icono nombre={icono} />
        )}
        <h2>{titulo}</h2>
        {extra && <span className="tarjeta-comanda-extra">{extra}</span>}
      </div>
      <div className="tarjeta-comanda-cuerpo">{children}</div>
    </section>
  );
}

// Estado de cada mesa del plano según la API
function estadoDeMesa(mesa) {
  if (!mesa) return "sin-cargar";
  if (mesa.comanda_abierta) return "ocupada";
  return mesa.estado_mesa ? "libre" : "sin-pedido";
}

// Minutos desde que se tomó el pedido, como en Django: 25', 3h o 2d
const MINUTOS_DEMORA = 30;
const minutosDesde = (fecha, ahora) => Math.max(0, Math.floor((ahora - new Date(fecha).getTime()) / 60000));
const textoEspera = (m) => (m < 60 ? `${m}'` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`);
const textoEsperaLargo = (m) => (m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} días`);
// Se demora lo que todavía no se entregó
const estaDemorada = (c, m) => ["pendiente", "en_preparacion"].includes(c.estado_comanda) && m >= MINUTOS_DEMORA;
const horaDe = (fecha) => new Date(fecha).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });

// Reloj que avanza cada minuto, para la espera de las mesas
function useMinuto() {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const reloj = setInterval(() => setAhora(Date.now()), 60000);
    return () => clearInterval(reloj);
  }, []);
  return ahora;
}

// Panel de una mesa con pedido: agregar productos, cobrar o ver la comanda
function PanelMesa({ lugar, comanda: original, ahora, onCerrar, onCobrar }) {
  const { puede } = useAuth();
  const boton = useRef(null);
  // Al marcarla como entregada se actualiza acá mismo y aparece Cobrar
  const [comanda, setComanda] = useState(original);
  const [entregando, setEntregando] = useState(false);
  const [error, setError] = useState("");
  const entregar = async () => {
    setEntregando(true);
    try {
      const { data } = await api.post(`/comandas/${comanda.id_comanda}/estado/`, { estado: "entregado" });
      setComanda({ ...comanda, estado_comanda: data.estado_comanda, estado_nombre: data.estado_nombre });
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setEntregando(false);
    }
  };
  const entregada = comanda.estado_comanda === "entregado";
  const cerrar = useRef(onCerrar);
  useEffect(() => {
    cerrar.current = onCerrar;
  });
  useEffect(() => {
    boton.current?.focus();
    const alPresionar = (e) => e.key === "Escape" && cerrar.current();
    document.addEventListener("keydown", alPresionar);
    return () => document.removeEventListener("keydown", alPresionar);
  }, []);
  const minutos = minutosDesde(comanda.fecha_hora, ahora);
  const puedeModificar = puede("comandas:modificar");
  const saldo = Number(comanda.saldo_pendiente ?? comanda.total_comanda);

  return createPortal(
    <>
      <div className="modal d-block" role="dialog" aria-modal="true" aria-labelledby="panel-mesa-titulo" onClick={(e) => e.target === e.currentTarget && onCerrar()}>
        <div className="modal-dialog modal-dialog-centered panel-mesa">
          <div className="modal-content">
            <div className="modal-header">
              <div className="modal-icono panel-mesa-icono" aria-hidden="true">
                <Icono nombre="table_restaurant" />
              </div>
              <div className="modal-titulos">
                <h2 className="modal-title" id="panel-mesa-titulo">
                  Mesa {lugar.numero}
                </h2>
                <p className="modal-subtitulo">
                  {lugar.mesa.ubicacion_nombre} · Comanda #{comanda.id_comanda}
                </p>
              </div>
              <button type="button" className="btn-cerrar-modal" aria-label="Cerrar" onClick={onCerrar}>
                <Icono nombre="close" />
              </button>
            </div>
            <div className="modal-body">
              <dl className="panel-mesa-datos">
                <div>
                  <dt>Mozo</dt>
                  <dd>{comanda.mozo}</dd>
                </div>
                <div>
                  <dt>Desde</dt>
                  <dd>{horaDe(comanda.fecha_hora)} h</dd>
                </div>
                <div>
                  <dt>Estado</dt>
                  <dd>{comanda.estado_nombre}</dd>
                </div>
                <div>
                  <dt>Esperando</dt>
                  <dd className={estaDemorada(comanda, minutos) ? "panel-mesa-demorada" : ""}>{textoEsperaLargo(minutos)}</dd>
                </div>
                <div>
                  <dt>Total</dt>
                  <dd>{dinero(comanda.total_comanda)}</dd>
                </div>
                <div>
                  <dt>Falta pagar</dt>
                  <dd className="panel-mesa-saldo">{dinero(saldo)}</dd>
                </div>
              </dl>
              <div className="panel-mesa-acciones">
                {puedeModificar && (
                  <Link ref={boton} to={`/comandas/${comanda.id_comanda}/editar`} className="btn btn-marca panel-mesa-boton">
                    <Icono nombre="add_shopping_cart" /> Agregar productos
                  </Link>
                )}
                {/* Solo se cobra lo que ya se entregó en la mesa */}
                {puedeModificar && saldo > 0 && entregada && (
                  <button type="button" className="btn btn-outline-secondary panel-mesa-boton" onClick={() => onCobrar(comanda)}>
                    <Icono nombre="payments" /> Cobrar
                  </button>
                )}
                {puedeModificar && !entregada && (
                  <button type="button" className="btn btn-outline-secondary panel-mesa-boton" disabled={entregando} onClick={entregar}>
                    <Icono nombre="room_service" /> {entregando ? "Guardando..." : "Marcar como entregada"}
                  </button>
                )}
                {error && <p className="panel-mesa-error">{error}</p>}
                <Link to={`/comandas/${comanda.id_comanda}`} className="panel-mesa-ver">
                  Ver la comanda completa
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="modal-backdrop show" />
    </>,
    document.body,
  );
}

// Plano del local: una mesa libre se elige con un toque; una con pedido abre su panel
function PlanoMesas({ mesas, abiertas, elegida, onElegir, onCambio, comandaEditada }) {
  const { usuario } = useAuth();
  const esCelular = useEsCelular();
  const [cobrando, setCobrando] = useState(null); // comanda con el modal de pago abierto
  const ahora = useMinuto();
  const [panel, setPanel] = useState(null); // número de la mesa con el panel abierto
  if (!mesas) return <Cargando />;
  const porNumero = new Map(mesas.map((m) => [m.numero_mesa, m]));
  const comandaDe = new Map((abiertas || []).map((c) => [c.id_comanda, c]));
  const enPlano = new Set(MESAS.map((m) => m.numero));
  const conEstado = (lugar, mesa) => {
    // Al editar, la mesa de esta comanda cuenta como libre: se puede dejar o cambiar por otra
    const propia = comandaEditada && mesa?.comanda_abierta === comandaEditada;
    return {
      ...lugar,
      mesa,
      estado: propia ? "libre" : estadoDeMesa(mesa),
      comanda: mesa?.comanda_abierta && !propia ? comandaDe.get(mesa.comanda_abierta) : null,
    };
  };
  const enDibujo = MESAS.map((lugar) => conEstado(lugar, porNumero.get(lugar.numero)));
  // Mesas registradas con un número que no está en el dibujo (ej. la 43): van debajo del plano,
  // con su estado como cualquier otra (libre, con pedido, demorada...)
  const fuera = mesas
    .filter((m) => !enPlano.has(m.numero_mesa))
    .sort((a, b) => a.numero_mesa - b.numero_mesa)
    .map((m) => conEstado({ numero: m.numero_mesa, fueraDelPlano: true }, m));
  const lugares = [...enDibujo, ...fuera];
  const cuantas = (estado) => lugares.filter((l) => l.estado === estado).length;
  const demoradas = lugares.filter((l) => l.comanda && estaDemorada(l.comanda, minutosDesde(l.comanda.fecha_hora, ahora))).length;
  const actual = mesas.find((m) => String(m.id_mesa) === String(elegida));
  // Las mesas abiertas del mozo que usa el sistema, de la más antigua a la más nueva
  const misMesas = lugares
    .filter((l) => !comandaEditada && l.comanda && usuario?.id_empleado && l.comanda.mozo_id === usuario.id_empleado)
    .sort((a, b) => new Date(a.comanda.fecha_hora) - new Date(b.comanda.fecha_hora));
  const lugarPanel = lugares.find((l) => l.numero === panel && l.comanda);

  // Una mesa: libre (se elige), con pedido (abre su panel), bloqueada al editar o sin cargar.
  // Las del dibujo van en su lugar; las de "Fuera del plano", en fila con su número.
  const dibujarMesa = (l) => {
    const texto = l.fueraDelPlano ? (
      <>Mesa {l.numero}</>
    ) : (
      <>
        <strong>{l.numero}</strong>
        <small>{l.capacidad} p.</small>
      </>
    );
    const lugar = l.fueraDelPlano ? {} : { style: l.pos };
    if (l.estado === "libre" || l.estado === "sin-pedido") {
      return boton(l.mesa, texto, l.estado, {
        ...lugar,
        "aria-label": l.fueraDelPlano ? `Mesa ${l.numero}, fuera del plano` : `Mesa ${l.numero}, ${l.capacidad} lugares`,
      });
    }
    if (l.estado === "ocupada" && comandaEditada) {
      return (
        <div key={l.numero} className="plano-mesa plano-mesa--ocupada plano-mesa--bloqueada" {...lugar} title={`Mesa ${l.numero} · Con pedido de otra comanda`}>
          {texto}
        </div>
      );
    }
    if (l.estado === "ocupada") {
      const minutos = l.comanda ? minutosDesde(l.comanda.fecha_hora, ahora) : 0;
      const demorada = l.comanda && estaDemorada(l.comanda, minutos);
      return (
        <button
          key={l.numero}
          type="button"
          className={`plano-mesa plano-mesa--ocupada ${demorada ? "plano-mesa--demorada" : ""}`}
          {...lugar}
          title={`Mesa ${l.numero} · Con pedido · Comanda #${l.mesa.comanda_abierta}`}
          aria-label={`Mesa ${l.numero}, con pedido: ver opciones`}
          disabled={!l.comanda}
          onClick={() => setPanel(l.numero)}
        >
          {texto}
          {l.comanda && (
            <span className="plano-espera" aria-label={`Esperando ${minutos} minutos`}>
              {textoEspera(minutos)}
            </span>
          )}
        </button>
      );
    }
    return (
      <div key={l.numero} className="plano-mesa plano-mesa--sin-cargar" {...lugar} title={`Mesa ${l.numero} · No está cargada`}>
        {texto}
      </div>
    );
  };

  // Celular: un botón grande por mesa, con su número y su estado, agrupados por zona
  const ZONAS_CELULAR = ["Salón", "Patio"];
  const porZona = new Map();
  for (const l of lugares) {
    if (!l.mesa) continue; // Lugar del dibujo sin mesa cargada
    const zona = l.mesa.ubicacion_nombre || "Otras";
    if (!porZona.has(zona)) porZona.set(zona, []);
    porZona.get(zona).push(l);
  }
  const zonasCelular = [...porZona.keys()].sort(
    (a, b) => (ZONAS_CELULAR.indexOf(a) + 1 || 99) - (ZONAS_CELULAR.indexOf(b) + 1 || 99) || a.localeCompare(b),
  );
  const mesaCelular = (l) => {
    const esElegida = String(l.mesa.id_mesa) === String(elegida);
    if (l.estado === "libre" || l.estado === "sin-pedido") {
      return (
        <button
          key={l.numero}
          type="button"
          className={`mesa-celular mesa-celular--${l.estado} ${esElegida ? "elegida" : ""}`}
          aria-pressed={esElegida}
          onClick={() => onElegir(String(l.mesa.id_mesa))}
        >
          <strong>{l.numero}</strong>
          <small>{esElegida ? "Elegida" : l.estado === "libre" ? "Libre" : "Sin pedido"}</small>
        </button>
      );
    }
    if (comandaEditada) {
      return (
        <span key={l.numero} className="mesa-celular mesa-celular--bloqueada" title="Con pedido de otra comanda">
          <strong>{l.numero}</strong>
          <small>Ocupada</small>
        </span>
      );
    }
    const minutos = l.comanda ? minutosDesde(l.comanda.fecha_hora, ahora) : 0;
    const demorada = l.comanda && estaDemorada(l.comanda, minutos);
    const lista = l.comanda?.listo_para_llevar && l.comanda.estado_comanda !== "entregado";
    const estado = demorada ? "demorada" : lista ? "lista" : "ocupada";
    return (
      <button
        key={l.numero}
        type="button"
        className={`mesa-celular mesa-celular--${estado}`}
        aria-label={`Mesa ${l.numero}, ${demorada ? "demorada" : lista ? "lista para llevar" : "con pedido"}: ver opciones`}
        disabled={!l.comanda}
        onClick={() => setPanel(l.numero)}
      >
        <strong>{l.numero}</strong>
        <small>{demorada ? `Demorada · ${textoEspera(minutos)}` : lista ? "Lista" : `Con pedido · ${textoEspera(minutos)}`}</small>
      </button>
    );
  };

  const boton = (mesa, texto, estado, extra = {}) => {
    const esElegida = String(mesa.id_mesa) === String(elegida);
    return (
      <button
        key={mesa.id_mesa}
        type="button"
        className={`plano-mesa plano-mesa--${estado} ${esElegida ? "plano-mesa--elegida" : ""}`}
        aria-pressed={esElegida}
        title={`Mesa ${mesa.numero_mesa}${estado === "sin-pedido" ? " · Ocupada sin pedido" : " · Libre"}`}
        onClick={() => onElegir(String(mesa.id_mesa))}
        {...extra}
      >
        {texto}
      </button>
    );
  };

  return (
    <div className="plano-elegir">
      {misMesas.length > 0 && (
        <div className="mis-mesas" aria-label="Tus mesas abiertas">
          <span className="mis-mesas-titulo">Tus mesas</span>
          {misMesas.map((l) => {
            const minutos = minutosDesde(l.comanda.fecha_hora, ahora);
            return (
              <button
                key={l.numero}
                type="button"
                className={`mis-mesas-boton ${estaDemorada(l.comanda, minutos) ? "mis-mesas-boton--demorada" : ""}`}
                onClick={() => setPanel(l.numero)}
              >
                <strong>Mesa {l.numero}</strong>
                <span>
                  {pesosCortos(l.comanda.total_comanda)} · {textoEspera(minutos)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="plano-cabecera">
        <p className="plano-elegida" aria-live="polite">
          {actual ? (
            <>
              Mesa elegida: <strong>Mesa {actual.numero_mesa} · {actual.ubicacion_nombre}</strong>
            </>
          ) : (
            "Tocá una mesa libre del plano."
          )}
        </p>
        <ul className="plano-leyenda">
          <li>
            <span className="plano-muestra plano-muestra--libre" /> Libre ({cuantas("libre")})
          </li>
          <li>
            <span className="plano-muestra plano-muestra--ocupada" /> Con pedido ({cuantas("ocupada")}){!comandaEditada && ": agregar o cobrar"}
          </li>
          {cuantas("sin-pedido") > 0 && (
            <li>
              <span className="plano-muestra plano-muestra--sin-pedido" /> Ocupada sin pedido ({cuantas("sin-pedido")})
            </li>
          )}
          <li>
            <span className="plano-muestra plano-muestra--elegida" /> Elegida
          </li>
          {!comandaEditada && (
            <li>
              <span className="plano-muestra plano-muestra--demorada" /> Demorada: más de {MINUTOS_DEMORA} min sin entregar
              {demoradas > 0 && ` (${demoradas})`}
            </li>
          )}
        </ul>
      </div>

      {esCelular ? (
        <div className="mesas-celular">
          {zonasCelular.map((zona) => (
            <section key={zona} aria-label={zona}>
              <h4 className="mesas-celular-zona">{zona}</h4>
              <div className="mesas-celular-grilla">{porZona.get(zona).map(mesaCelular)}</div>
            </section>
          ))}
        </div>
      ) : (
        <>
      <div className="plano-desplazable">
        <div className="plano" style={{ aspectRatio: PROPORCION }}>
          {ZONAS.map((z) => (
            <div key={z.nombre} className={`plano-zona ${z.clase}`} style={posicion(z.x, z.y, z.ancho, z.alto)}>
              <span className="plano-zona-nombre">{z.nombre}</span>
            </div>
          ))}
          {ELEMENTOS.map((e) => (
            <div key={e.nombre} className={`plano-elemento ${e.clase}`} style={posicion(e.x, e.y, e.ancho, e.alto)} aria-hidden="true">
              <span>{e.nombre}</span>
            </div>
          ))}
          {PILARES.map((pos, i) => (
            <div key={i} className="plano-pilar" style={pos} aria-hidden="true" />
          ))}
          {enDibujo.map((l) => dibujarMesa(l))}
        </div>
      </div>

      {fuera.length > 0 && (
        <div className="plano-fuera">
          <span>Fuera del plano:</span>
          {fuera.map((l) => dibujarMesa(l))}
        </div>
      )}
        </>
      )}

      {lugarPanel && (
        <PanelMesa
          lugar={lugarPanel}
          comanda={lugarPanel.comanda}
          ahora={ahora}
          onCerrar={() => {
            setPanel(null);
            onCambio(); // por si la marcó como entregada
          }}
          onCobrar={(comanda) => {
            setPanel(null);
            setCobrando(comanda);
          }}
        />
      )}
      {/* Cobrar ahí mismo, sin ir al detalle de la comanda (como en Django) */}
      {cobrando && (
        <Cobro
          comanda={cobrando}
          onCerrar={() => setCobrando(null)}
        />
      )}
    </div>
  );
}

// Si hay un pedido sin guardar, avisa antes de salir: al cerrar o recargar la pestaña
// (aviso del navegador) y al tocar un enlace del sistema (ventana propia)
function useAvisoSinGuardar(activo) {
  const confirmar = useConfirmar();
  const navegar = useNavigate();
  useEffect(() => {
    if (!activo) return undefined;
    const alSalir = (evento) => {
      evento.preventDefault();
      evento.returnValue = "";
    };
    const alTocar = async (evento) => {
      const enlace = evento.target.closest?.("a[href]");
      if (!enlace || enlace.target === "_blank" || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.button !== 0) return;
      const destino = new URL(enlace.href, window.location.href);
      if (destino.origin !== window.location.origin) return;
      evento.preventDefault();
      evento.stopPropagation();
      const salir = await confirmar({
        titulo: "Pedido sin guardar",
        mensaje: "Tenés productos o cambios sin guardar en esta comanda. Si salís, se pierden.",
        textoConfirmar: "Salir sin guardar",
        iconoConfirmar: "logout",
        icono: "warning",
        peligro: true,
      });
      if (salir) {
        window.removeEventListener("beforeunload", alSalir);
        document.removeEventListener("click", alTocar, true);
        navegar(destino.pathname + destino.search + destino.hash);
      }
    };
    window.addEventListener("beforeunload", alSalir);
    // En la fase de captura: antes de que el enlace de React cambie de pantalla
    document.addEventListener("click", alTocar, true);
    return () => {
      window.removeEventListener("beforeunload", alSalir);
      document.removeEventListener("click", alTocar, true);
    };
  }, [activo, confirmar, navegar]);
}

const pesosCortos = (valor) => `$${Math.round(Number(valor) || 0).toLocaleString("es-AR")}`;

function Editor({ id, productos, mesas, comanda, mozos, abiertas, onCambioPlano }) {
  const esEdicion = !!id;
  const { usuario } = useAuth();
  const [parametros] = useSearchParams();
  const navegar = useNavigate();
  const avisoCobro = useLocation().state?.aviso;

  const [mesa, setMesa] = useState(esEdicion ? String(comanda.mesa) : parametros.get("mesa") || "");
  // Por defecto, el que está usando el sistema (o el mozo que ya tenía la comanda)
  const [mozo, setMozo] = useState(String((esEdicion ? comanda.mozo_id : usuario?.id_empleado) ?? ""));
  const [observaciones, setObservaciones] = useState(comanda?.observaciones_comanda || "");
  // [{linea, tipo, id, nombre, precio, cantidad, nota}]
  const [pedido, setPedido] = useState(() =>
    (comanda?.items || []).map(({ tipo: t, id: i, nombre, precio, cantidad, observacion }) =>
      nuevaLinea({ tipo: t, id: i, nombre, precio, cantidad, nota: observacion || "" }),
    ),
  );
  const [buscar, setBuscar] = useState("");
  const [tipo, setTipo] = useState("todos");
  // Categoría de plato o tipo de bebida elegido en la segunda fila ("" = todas)
  const [categoria, setCategoria] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  // Con pagos se puede cambiar el pedido (incluso quitar algo cargado por error),
  // siempre que el total no quede por debajo de lo que ya se pagó
  const pagado = Number(comanda?.total_pagado || 0);
  // Unidades ya cobradas de cada producto (cobro por productos o pago del total): no se pueden quitar
  const pagadoPor = useMemo(() => {
    const porProducto = {};
    for (const item of comanda?.items || []) {
      if (item.pagado) porProducto[clave(item)] = (porProducto[clave(item)] || 0) + item.pagado;
    }
    return porProducto;
  }, [comanda]);

  const visibles = useMemo(() => {
    const texto = normalizar(buscar.trim());
    return productos.filter(
      (p) =>
        (tipo === "todos" || p.tipo === tipo) &&
        (!categoria || p.categoria === categoria) &&
        (normalizar(p.nombre).includes(texto) || normalizar(p.categoria).includes(texto)),
    );
  }, [productos, buscar, tipo, categoria]);

  // Categorías de platos o tipos de bebida que tienen productos, como la fila de Django
  const categorias = useMemo(() => {
    if (tipo === "todos") return [];
    const nombres = new Set(productos.filter((p) => p.tipo === tipo).map((p) => p.categoria).filter(Boolean));
    return [...nombres].sort((a, b) => a.localeCompare(b));
  }, [productos, tipo]);

  const total = pedido.reduce((suma, i) => suma + Number(i.precio) * i.cantidad, 0);
  const unidades = pedido.reduce((suma, i) => suma + i.cantidad, 0);

  // Celular: el carrito es una hoja que sube desde abajo al tocar la barra fija
  const esCelular = useEsCelular();
  const [carritoAbierto, setCarritoAbierto] = useState(false);
  const hojaAbierta = esCelular && carritoAbierto;
  useEffect(() => {
    if (!hojaAbierta) return undefined;
    const alPresionar = (e) => e.key === "Escape" && setCarritoAbierto(false);
    document.addEventListener("keydown", alPresionar);
    return () => document.removeEventListener("keydown", alPresionar);
  }, [hojaAbierta]);

  // ¿Hay cambios sin guardar? Se compara con cómo estaba al abrir la pantalla
  const huella = (lineas, m, z, o) => JSON.stringify([lineas.map((i) => [i.tipo, i.id, i.cantidad, i.nota.trim()]), m, z, o.trim()]);
  const [original] = useState(() => huella(pedido, mesa, mozo, observaciones));
  const sinGuardar = !guardando && huella(pedido, mesa, mozo, observaciones) !== original;
  useAvisoSinGuardar(sinGuardar);

  // Producto con la ventana de notas abierta, y el último sumado (para marcarlo un instante)
  const [notasDe, setNotasDe] = useState(null);
  const [recien, setRecien] = useState(null);
  const marca = useRef(null);
  useEffect(() => () => clearTimeout(marca.current), []);

  // Suma uno a la línea del producto que no tiene nota; si no hay, abre una línea nueva
  const agregar = (producto) => {
    setRecien(clave(producto));
    clearTimeout(marca.current);
    marca.current = setTimeout(() => setRecien(null), 400);
    sumarUno(producto);
  };
  const sumarUno = (producto) =>
    setPedido((actual) => {
      const existe = actual.find((i) => clave(i) === clave(producto) && !i.nota);
      if (existe) return actual.map((i) => (i === existe ? { ...i, cantidad: Math.min(MAXIMO, i.cantidad + 1) } : i));
      return [...actual, nuevaLinea({ tipo: producto.tipo, id: producto.id, nombre: producto.nombre, precio: producto.precio, cantidad: 1, nota: "" })];
    });

  // El resumen muestra una fila por producto, sumando sus líneas
  const grupos = [];
  pedido.forEach((i) => {
    const grupo = grupos.find((g) => g.k === clave(i));
    if (grupo) {
      grupo.cantidad += i.cantidad;
      grupo.ultima = i;
    } else {
      grupos.push({ k: clave(i), item: i, cantidad: i.cantidad, ultima: i });
    }
  });

  // ¿Se puede bajar esta línea a esa cantidad? Ni el total puede quedar debajo de lo ya pagado,
  // ni el producto debajo de las unidades que ya se cobraron
  const totalCon = (item, cantidad) => total - Number(item.precio) * item.cantidad + Number(item.precio) * cantidad;
  const productoCon = (item, cantidad) =>
    pedido.filter((i) => clave(i) === clave(item)).reduce((suma, i) => suma + i.cantidad, 0) - item.cantidad + cantidad;
  const cubreLoCobrado = (item, cantidad) => productoCon(item, cantidad) >= (pagadoPor[clave(item)] || 0);
  const permitido = (item, cantidad) => cubreLoCobrado(item, cantidad) && (!pagado || totalCon(item, cantidad) >= pagado - 0.005);

  const cambiarCantidad = (item, cantidad) => {
    if (!cubreLoCobrado(item, Math.max(cantidad, 0))) {
      const cobrados = pagadoPor[clave(item)];
      setError(`Ya se cobraron ${cobrados} × ${item.nombre}: no se puede dejar menos de ${cobrados === 1 ? "eso" : cobrados}.`);
      return;
    }
    if (!permitido(item, Math.max(cantidad, 0))) {
      setError(
        `No se puede: el total quedaría en ${dinero(totalCon(item, Math.max(cantidad, 0)))} y ya se pagaron ${dinero(pagado)}. Lo pagado no se puede devolver desde acá.`,
      );
      return;
    }
    setError("");
    if (cantidad < 1) {
      setPedido((actual) => actual.filter((i) => i.linea !== item.linea));
      return;
    }
    setPedido((actual) => actual.map((i) => (i.linea === item.linea ? { ...i, cantidad: Math.min(MAXIMO, cantidad) } : i)));
  };

  const cambiarNota = (item, nota) => setPedido((actual) => actual.map((i) => (i.linea === item.linea ? { ...i, nota } : i)));

  // Separa una unidad en otra línea, para darle otra nota (ej: 2 con hielo y 1 sin hielo)
  const separar = (item) =>
    setPedido((actual) => {
      const lugar = actual.findIndex((i) => i.linea === item.linea);
      const nueva = nuevaLinea({ ...item, cantidad: 1, nota: "" });
      const copia = actual.map((i) => (i.linea === item.linea ? { ...i, cantidad: i.cantidad - 1 } : i));
      copia.splice(lugar + 1, 0, nueva);
      return copia;
    });

  const guardar = async (evento) => {
    evento.preventDefault();
    setError("");
    if (!esEdicion && !mesa) return setError("Elegí una mesa.");
    if (!pedido.length) return setError("Agregá al menos un plato o una bebida.");
    const cuerpo = {
      observaciones: observaciones.trim(),
      items: pedido.map(({ tipo: t, id: i, cantidad, nota }) => ({ tipo: t, id: i, cantidad, observacion: nota.trim() })),
      ...(mozo ? { mozo: Number(mozo) } : {}),
    };
    setGuardando(true);
    try {
      const { data } = esEdicion
        ? await api.patch(`/comandas/${id}/`, { ...cuerpo, ...(mesa && mesa !== String(comanda.mesa) ? { mesa: Number(mesa) } : {}) })
        : await api.post("/comandas/", { ...cuerpo, mesa: Number(mesa) });
      // Se va directo a imprimir el ticket; al terminar, vuelve al listado con el aviso
      const aviso = esEdicion ? `Comanda #${data.id_comanda} guardada.` : `Comanda #${data.id_comanda} registrada en la mesa ${data.mesa_numero}.`;
      // Al editar: si solo se sumaron productos, el ticket lleva solo eso (la cocina ya tiene lo demás)
      const agregados = esEdicion ? lineasAgregadas(comanda.items, data.items) : [];
      const tipoTicket = !esEdicion ? "" : agregados.length ? "&agregado=1" : "&modificada=1";
      navegar(`/comandas/${data.id_comanda}/tickets?imprimir=1${tipoTicket}`, { state: { aviso, resaltar: data.id_comanda, agregados } });
    } catch (e) {
      setError(mensajeDeError(e));
      setGuardando(false);
    }
  };

  const volver = esEdicion ? `/comandas/${id}` : "/comandas";

  return (
    <form onSubmit={guardar} className="contenedor-comanda">
      <Encabezado
        titulo={esEdicion ? `Editar comanda #${id}` : "Nueva comanda"}
        subtitulo={
          esEdicion
            ? `Mesa ${comanda.mesa_numero} · desde las ${new Date(comanda.fecha_hora).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false })}. Cambiá la mesa, el mozo o los productos.`
            : "Elegí el mozo, la mesa en el plano y los productos."
        }
        icono={esEdicion ? "edit" : "add"}
        volver={volver}
      >
        <Link className="btn btn-outline-secondary" to="/comandas">
          <Icono nombre="list" /> Ver comandas
        </Link>
      </Encabezado>
      <Notificar texto={error || mesas.error || mozos.error} onListo={() => setError("")} />
      {/* Al volver del comprobante después de cobrar una mesa */}
      <Notificar tipo="success" texto={avisoCobro} />
      {pagado > 0 && (
        <Alerta tipo="warning">
          Ya se pagaron {dinero(comanda.total_pagado)} de esta comanda. Podés cambiar el pedido y quitar lo que se cargó por error, mientras el total no quede por debajo de lo ya pagado.
          {Object.keys(pagadoPor).length > 0 && " Lo marcado como pagado no se puede quitar."}
        </Alerta>
      )}

      <Tarjeta paso={1} titulo="Mozo" className="tarjeta-mozos">
        <ElegirMozo mozos={mozos.datos} elegido={mozo} onElegir={setMozo} />
      </Tarjeta>

      <Tarjeta paso={2} titulo="Mesa" className="tarjeta-plano">
        <PlanoMesas
          mesas={mesas.datos}
          abiertas={abiertas}
          elegida={mesa}
          onElegir={setMesa}
          onCambio={onCambioPlano}
          comandaEditada={esEdicion ? comanda.id_comanda : undefined}
        />
        <div className="observaciones-mesa">
          <label htmlFor="observaciones" className="form-label">
            Observaciones (opcional)
          </label>
          <textarea
            id="observaciones"
            className="form-control"
            rows={2}
            maxLength={250}
            placeholder="Ej: es un cumpleaños, festejo de fin de año, aniversario..."
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
          />
        </div>
      </Tarjeta>

      <div className="comanda-layout">
        <div className="comanda-izquierda">
          <Tarjeta paso={3} titulo="Productos" extra="Tocá un producto para sumarlo.">
            <div className="productos-filtros">
            <div className="buscador-ingredientes mb-3">
              <Icono nombre="search" />
              <input type="search" placeholder="Buscar plato o bebida..." aria-label="Buscar producto" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
            </div>
            <div className="pestanas-productos" role="group" aria-label="Tipo de producto">
              {PESTANAS.map((p) => (
                <button
                  key={p.valor}
                  type="button"
                  className={`pestana-producto ${tipo === p.valor ? "activa" : ""}`}
                  aria-pressed={tipo === p.valor}
                  onClick={() => {
                    setTipo(p.valor);
                    setCategoria(""); // Al cambiar de pestaña vuelve a "Todas las categorías"
                  }}
                >
                  {p.icono && <Icono nombre={p.icono} />} {p.texto}
                </button>
              ))}
            </div>
            </div>
            {categorias.length > 0 && (
              <div className="tabs-categorias" role="group" aria-label={tipo === "plato" ? "Categoría de plato" : "Tipo de bebida"}>
                <button type="button" className={`cat-btn ${!categoria ? "activo" : ""}`} aria-pressed={!categoria} onClick={() => setCategoria("")}>
                  {tipo === "plato" ? "Todas las categorías" : "Todos los tipos"}
                </button>
                {categorias.map((c) => (
                  <button key={c} type="button" className={`cat-btn ${categoria === c ? "activo" : ""}`} aria-pressed={categoria === c} onClick={() => setCategoria(c)}>
                    {c}
                  </button>
                ))}
              </div>
            )}
            <div className="grilla-productos">
              {visibles.map((p) => {
                const lineas = pedido.filter((i) => clave(i) === clave(p));
                const cantidad = lineas.reduce((s, i) => s + i.cantidad, 0);
                const notas = lineas.filter((i) => i.nota.trim());
                return (
                  // Toda la tarjeta se toca para sumar, como en Django
                  <div
                    key={clave(p)}
                    className={`tarjeta-producto producto-card ${cantidad ? "en-pedido" : ""} ${recien === clave(p) ? "recien-agregado" : ""}`}
                    onClick={() => agregar(p)}
                  >
                    {cantidad > 0 && <span className="prod-en-pedido">{cantidad} en el pedido</span>}
                    <div className="tarjeta-producto-info">
                      {/* Los productos vienen de lo más pedido a lo menos; los primeros, marcados */}
                      {p.destacado && <span className="prod-destacado">Más pedido</span>}
                      <strong>{p.nombre}</strong>
                      <small>
                        {p.tipo === "plato" ? "Platos" : "Bebidas"} | {p.categoria}
                      </small>
                      <span className="tarjeta-producto-precio">{dinero(p.precio)}</span>
                      {cantidad > 0 && (
                        // Notas rápidas directo en la tarjeta: se aplican a la primera línea del producto
                        <div className="notas-rapidas notas-en-tarjeta" role="group" aria-label={`Notas para ${p.nombre}`} onClick={(e) => e.stopPropagation()}>
                          {NOTAS[p.tipo].map((nota) => {
                            const activa = tieneNota(lineas[0].nota, nota);
                            return (
                              <button
                                key={nota}
                                type="button"
                                className={`nota-rapida ${activa ? "activa" : ""}`}
                                aria-pressed={activa}
                                onClick={() => cambiarNota(lineas[0], alternarNota(lineas[0].nota, nota))}
                              >
                                {nota}
                              </button>
                            );
                          })}
                          <button type="button" className="nota-rapida nota-otra" onClick={() => setNotasDe(clave(p))} title="Escribir otra nota o separar unidades">
                            <Icono nombre="edit_note" /> Otra
                          </button>
                        </div>
                      )}
                      {/* Se escribe la nota cuando hay unidades separadas o texto propio (que no está en los botones) */}
                      {(lineas.length > 1 || partesNota(lineas[0]?.nota || "").some((n) => !NOTAS[p.tipo].includes(n.toLowerCase()))) && (
                        <span className="producto-notas">{notas.map((i) => `${i.cantidad} ${i.nota}`).join(" · ")}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="boton-agregar"
                      aria-label={`Agregar ${p.nombre}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        agregar(p);
                      }}
                    >
                      <Icono nombre="add" />
                    </button>
                  </div>
                );
              })}
              {!visibles.length && <p className="text-secondary">No hay productos disponibles con esa búsqueda.</p>}
            </div>
          </Tarjeta>
        </div>

        <aside className={`comanda-derecha ${hojaAbierta ? "carrito-abierto" : ""}`} aria-hidden={esCelular && !carritoAbierto ? true : undefined}>
          {esCelular && (
            <button type="button" className="hoja-cerrar" aria-label="Cerrar el pedido" onClick={() => setCarritoAbierto(false)}>
              <span className="hoja-agarre" aria-hidden="true" />
              <Icono nombre="expand_more" />
            </button>
          )}
          <Tarjeta icono="shopping_cart" titulo="Resumen del pedido" className="resumen-pedido">
            {!pedido.length ? (
              <div className="carrito-vacio">
                <Icono nombre="remove_shopping_cart" />
                <p>No hay productos agregados</p>
              </div>
            ) : (
              <ul className="lista-pedido">
                {/* Una fila por producto (las notas se ven y se cambian en la tarjeta del producto) */}
                {grupos.map(({ k, item, cantidad, ultima }) => (
                  <li key={k} className="item-carrito">
                    <div className="flex-grow-1 min-w-0">
                      <div className="fw-semibold text-truncate">{item.nombre}</div>
                      <div className="small text-secondary">
                        {dinero(item.precio)} · <strong>{dinero(Number(item.precio) * cantidad)}</strong>
                      </div>
                      {pagadoPor[k] > 0 && (
                        <span className={`chip-pagado ${pagadoPor[k] < cantidad ? "parte" : ""}`}>
                          <Icono nombre={pagadoPor[k] < cantidad ? "timelapse" : "check_circle"} />
                          {pagadoPor[k] < cantidad ? `${pagadoPor[k]} pagado${pagadoPor[k] === 1 ? "" : "s"}` : "Pagado"}
                        </span>
                      )}
                    </div>
                    <div className="contador-cantidad">
                      <button
                        type="button"
                        aria-label={`Quitar uno de ${item.nombre}`}
                        disabled={cantidad <= (pagadoPor[k] || 0)}
                        title={cantidad <= (pagadoPor[k] || 0) ? "Ya está pagado: no se puede quitar" : undefined}
                        onClick={() => cambiarCantidad(ultima, ultima.cantidad - 1)}
                      >
                        <Icono nombre={cantidad === 1 && permitido(ultima, 0) ? "delete" : "remove"} />
                      </button>
                      <input
                        inputMode="numeric"
                        aria-label={`Cantidad de ${item.nombre}`}
                        value={cantidad}
                        onChange={(e) => {
                          const n = Number(e.target.value.replace(/\D/g, ""));
                          // La diferencia se aplica a la última línea del producto
                          if (n && ultima.cantidad + n - cantidad >= 1) cambiarCantidad(ultima, ultima.cantidad + n - cantidad);
                        }}
                      />
                      <button type="button" aria-label={`Agregar uno de ${item.nombre}`} onClick={() => sumarUno(item)}>
                        <Icono nombre="add" />
                      </button>
                    </div>
                    {esCelular && (
                      <button type="button" className="carrito-notas" onClick={() => setNotasDe(k)} aria-label={`Notas de ${item.nombre}`}>
                        <Icono nombre="edit_note" /> Notas
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div className="total-pedido">
              <span>Total</span>
              <strong>{dinero(total)}</strong>
            </div>
            <div className="aviso-precios">
              <Icono nombre="info" /> Los precios se calculan automáticamente.
            </div>
            <div className="acciones-pedido">
              <Link className="btn btn-outline-secondary" to={volver}>
                Cancelar
              </Link>
              <button type="submit" className="btn btn-marca" disabled={guardando}>
                {guardando ? "Guardando..." : esEdicion ? "Guardar cambios" : "Crear comanda"}
              </button>
            </div>
          </Tarjeta>
        </aside>
      </div>
      {/* Celular: barra fija con el total y el botón principal; al tocarla se abre el pedido */}
      {esCelular && (
        <>
          {hojaAbierta && <div className="hoja-fondo" onClick={() => setCarritoAbierto(false)} aria-hidden="true" />}
          <div className="barra-carrito">
            <button type="button" className="barra-carrito-resumen" aria-expanded={carritoAbierto} onClick={() => setCarritoAbierto(!carritoAbierto)}>
              <Icono nombre="shopping_cart" />
              <span>
                <strong>
                  {unidades} producto{unidades === 1 ? "" : "s"}
                </strong>{" "}
                · {dinero(total)}
              </span>
              <Icono nombre={carritoAbierto ? "expand_more" : "expand_less"} />
            </button>
            <button type="submit" className="btn btn-marca barra-carrito-accion" disabled={guardando}>
              {guardando ? "Guardando..." : esEdicion ? "Guardar" : "Crear comanda"}
            </button>
          </div>
        </>
      )}
      {notasDe && (
        <NotasProducto
          lineas={pedido.filter((i) => clave(i) === notasDe)}
          onNota={cambiarNota}
          onSeparar={separar}
          onCerrar={() => setNotasDe(null)}
        />
      )}
    </form>
  );
}

// Ventana para escribir la nota de un producto, con notas rápidas y la opción de separar una unidad
function NotasProducto({ lineas, onNota, onSeparar, onCerrar }) {
  const caja = useRef(null);
  const cerrar = useRef(onCerrar);
  useEffect(() => {
    cerrar.current = onCerrar;
  });
  useEffect(() => {
    caja.current?.querySelector("input")?.focus();
    const alPresionar = (e) => e.key === "Escape" && cerrar.current();
    document.addEventListener("keydown", alPresionar);
    return () => document.removeEventListener("keydown", alPresionar);
  }, []);
  // Si se borraron todas las unidades, la ventana ya no tiene qué mostrar
  useEffect(() => {
    if (!lineas.length) cerrar.current();
  }, [lineas.length]);
  if (!lineas.length) return null;
  const { nombre, tipo } = lineas[0];

  return createPortal(
    <>
      <div className="modal d-block" role="dialog" aria-modal="true" aria-labelledby="titulo-notas" onClick={(e) => e.target === e.currentTarget && onCerrar()}>
        <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable">
          <div className="modal-content" ref={caja}>
            <div className="modal-header">
              <div className="modal-icono" aria-hidden="true">
                <Icono nombre="edit_note" />
              </div>
              <div className="modal-titulos">
                <h2 className="modal-title" id="titulo-notas">
                  Nota para {nombre}
                </h2>
              </div>
              <button type="button" className="btn-cerrar-modal" aria-label="Cerrar" onClick={onCerrar}>
                <Icono nombre="close" />
              </button>
            </div>
            <div className="modal-body">
              {lineas.map((item, n) => (
                <div key={item.linea} className="nota-linea">
                  {lineas.length > 1 && (
                    <span className="nota-linea-titulo">
                      {item.cantidad} {item.cantidad === 1 ? "unidad" : "unidades"}
                    </span>
                  )}
                  <input
                    type="text"
                    className="form-control nota-item"
                    maxLength={120}
                    aria-label={`Nota ${n + 1} para ${nombre}`}
                    placeholder={tipo === "bebida" ? "Nota para el bar (ej: sin hielo)" : "Nota para la cocina (ej: sin sal)"}
                    value={item.nota}
                    onChange={(e) => onNota(item, e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), onCerrar())}
                  />
                  <div className="notas-rapidas" role="group" aria-label="Notas rápidas">
                    {NOTAS[tipo].map((nota) => {
                      const activa = tieneNota(item.nota, nota);
                      return (
                        <button
                          key={nota}
                          type="button"
                          className={`nota-rapida ${activa ? "activa" : ""}`}
                          aria-pressed={activa}
                          onClick={() => onNota(item, alternarNota(item.nota, nota))}
                        >
                          {nota}
                        </button>
                      );
                    })}
                  </div>
                  {item.cantidad > 1 && (
                    <button type="button" className="btn-separar" onClick={() => onSeparar(item)}>
                      <Icono nombre="call_split" /> Separar una con otra nota
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-marca" onClick={onCerrar}>
                Listo
              </button>
            </div>
          </div>
        </div>
      </div>
      <div className="modal-backdrop show" />
    </>,
    document.body,
  );
}
