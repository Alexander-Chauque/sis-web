// Inicio: panel con la información del día.
// Arriba la foto de la peña con el saludo y los accesos rápidos; después los números del día,
// las ventas de la semana, las comandas activas, el estado de las mesas y los avisos.
// Cada bloque se muestra solo si el cargo puede leer ese módulo.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { Cargando } from "../components/Cargando";
import { Alerta } from "../components/Comunes";
import { Icono } from "../components/Icono";
import { useAuth } from "../context/AuthContext";
import { useCarga } from "../hooks/useCarga";

const MAXIMO_COMANDAS = 8;
const MAXIMO_AVISOS = 4;
const ESTADOS_ACTIVOS = ["pendiente", "en_preparacion", "entregado"];
const ICONO_AVISO = { COMANDA_DEMORADA: "timer", CAJA_ABIERTA: "point_of_sale", VENTA_INUSUAL: "trending_up" };

const plural = (n, palabra) => `${n} ${palabra}${n === 1 ? "" : "s"}`;
const pesos = (valor) => `$${Math.round(Number(valor) || 0).toLocaleString("es-AR")}`;
// "$1,2M" o "$850k" para las barras de la semana
const pesosCortos = (valor) => {
  const n = Number(valor) || 0;
  if (n >= 1e6) return `$${(n / 1e6).toLocaleString("es-AR", { maximumFractionDigits: 1 })}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}k`;
  return `$${Math.round(n)}`;
};
const horaCorta = (valor) => new Date(valor).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });

// "d/m H:i" como el inicio de Django
function diaYHora(valor) {
  const d = new Date(valor);
  const dos = (n) => String(n).padStart(2, "0");
  return `${dos(d.getDate())}/${dos(d.getMonth() + 1)} ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

// Saludo con un ícono según el momento del día: sol a la mañana, atardecer a la tarde y luna a la noche
function saludo(hora) {
  if (hora >= 6 && hora < 13) return { icono: "wb_sunny", frase: "Que tengas una linda mañana en la peña" };
  if (hora >= 13 && hora < 20) return { icono: "wb_twilight", frase: "Que tengas una linda tarde en la peña" };
  return { icono: "dark_mode", frase: "Que tengas un gran servicio esta noche" };
}

// Fecha y hora que se actualizan solas
function useAhora() {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const reloj = setInterval(() => setAhora(new Date()), 30000);
    return () => clearInterval(reloj);
  }, []);
  return ahora;
}

// Hoy contra ayer: "▲ 12% vs ayer", "▼ 5% vs ayer", "Igual que ayer" o "Ayer sin ventas"
function Tendencia({ hoy, ayer }) {
  const actual = Number(hoy) || 0;
  const anterior = Number(ayer) || 0;
  if (!anterior) return actual ? <span className="inicio-tendencia">Ayer sin ventas</span> : null;
  const cambio = Math.round(((actual - anterior) * 100) / anterior);
  if (!cambio) return <span className="inicio-tendencia">Igual que ayer</span>;
  return (
    <span className={`inicio-tendencia ${cambio > 0 ? "sube" : "baja"}`} title={`Ayer: ${pesos(anterior)}`}>
      <Icono nombre={cambio > 0 ? "trending_up" : "trending_down"} /> {Math.abs(cambio)}% vs ayer
    </span>
  );
}

function Indicador({ a, icono, tono = "naranja", nombre, valor, detalle, extra }) {
  return (
    <Link to={a} className="inicio-indicador">
      <div className="inicio-indicador-cabecera">
        <span className="inicio-indicador-nombre">{nombre}</span>
        <Icono nombre={icono} className={`inicio-indicador-icono tono-${tono}`} />
      </div>
      <strong className="inicio-indicador-valor">{valor}</strong>
      <div className="inicio-indicador-pie">
        {extra}
        <span className="inicio-indicador-detalle">{detalle}</span>
      </div>
    </Link>
  );
}

function CabeceraPanel({ id, icono, tono = "naranja", titulo, texto, a, enlace }) {
  return (
    <div className="inicio-panel-cabecera">
      <div className="inicio-panel-titulo">
        {icono && <Icono nombre={icono} className={`inicio-panel-icono tono-${tono}`} />}
        <div>
          <h2 id={id}>{titulo}</h2>
          <p>{texto}</p>
        </div>
      </div>
      {a && (
        <Link to={a} className="inicio-enlace">
          {enlace} <Icono nombre="arrow_forward" />
        </Link>
      )}
    </div>
  );
}

function Vacio({ icono, titulo, texto }) {
  return (
    <div className="inicio-vacio">
      <Icono nombre={icono} />
      <strong>{titulo}</strong>
      {texto && <p>{texto}</p>}
    </div>
  );
}

// Lo cobrado cada día de la última semana, en barras; hoy resaltado
function VentasSemana({ dias }) {
  const maximo = Math.max(...dias.map((d) => Number(d.total)), 1);
  const total = dias.reduce((s, d) => s + Number(d.total), 0);
  const conVentas = dias.filter((d) => Number(d.total) > 0).length;
  return (
    <section className="inicio-panel" aria-labelledby="titulo-semana">
      <CabeceraPanel
        id="titulo-semana"
        icono="bar_chart"
        tono="verde"
        titulo="Ventas de la semana"
        texto={`${pesos(total)} en los últimos 7 días${conVentas ? ` · promedio ${pesos(total / conVentas)} por día con ventas` : ""}`}
        a="/reportes"
        enlace="Ver reportes"
      />
      <div className="inicio-semana" role="img" aria-label={`Ventas por día: ${dias.map((d) => `${d.fecha} ${pesos(d.total)}`).join(", ")}`}>
        {dias.map((d, n) => {
          const fecha = new Date(`${d.fecha}T12:00:00`);
          const esHoy = n === dias.length - 1;
          const alto = Math.round((Number(d.total) * 100) / maximo);
          return (
            <div key={d.fecha} className={`inicio-semana-dia ${esHoy ? "hoy" : ""}`} title={`${plural(d.cobros, "cobro")} · ${pesos(d.total)}`}>
              <span className="inicio-semana-monto">{Number(d.total) ? pesosCortos(d.total) : "–"}</span>
              <div className="inicio-semana-columna">
                <div className="inicio-semana-barra" style={{ height: `${Math.max(alto, Number(d.total) ? 4 : 0)}%` }} />
              </div>
              <span className="inicio-semana-etiqueta">
                {esHoy ? "Hoy" : fecha.toLocaleDateString("es-AR", { weekday: "short" }).replace(".", "")}
                <small>{fecha.getDate()}</small>
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// Mesas ocupadas y libres por ubicación (Salón, Patio)
function zonasDeMesas(mesas) {
  const zonas = new Map();
  mesas.forEach((m) => {
    const nombre = m.ubicacion_nombre || "Sin ubicación";
    const zona = zonas.get(nombre) || { nombre, total: 0, ocupadas: 0 };
    zona.total += 1;
    if (!m.estado_mesa || m.comanda_abierta) zona.ocupadas += 1;
    zonas.set(nombre, zona);
  });
  return [...zonas.values()].map((z) => ({ ...z, disponibles: z.total - z.ocupadas, porcentaje: Math.round((z.ocupadas * 100) / z.total) }));
}

export default function Panel() {
  const { usuario, puede } = useAuth();
  const verMesas = puede("mesas:leer");
  const verComandas = puede("comandas:leer");
  const verCaja = puede("caja:leer");
  const verProductos = puede("platos:leer") || puede("bebidas:leer");

  const { datos: resumen, error } = useCarga("/resumen/");
  const mesas = useCarga(verMesas ? "/mesas/" : null);
  const comandas = useCarga(verComandas ? "/comandas/" : null, { abiertas: "1" });
  const cajas = useCarga(verCaja ? "/cajas/" : null, { estado: "abierto" });
  // Avisos: las notificaciones sin leer del cargo, como en el inicio de Django
  const avisos = useCarga("/notificaciones/", { estado: "sin_leer", por_pagina: MAXIMO_AVISOS });
  const ahora = useAhora();

  const nombre = usuario?.nombre?.split(" ")[0] || usuario?.usuario;
  const fecha = ahora.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });

  const activas = (comandas.datos || []).filter((c) => ESTADOS_ACTIVOS.includes(c.estado_comanda));
  const recientes = activas.slice(0, MAXIMO_COMANDAS);
  const zonas = zonasDeMesas(mesas.datos || []);
  const ocupadas = zonas.reduce((s, z) => s + z.ocupadas, 0);
  const disponibles = zonas.reduce((s, z) => s + z.disponibles, 0);
  const cajaAbierta = cajas.datos?.caja_abierta ? cajas.datos.resultados.find((c) => c.id_caja === cajas.datos.caja_abierta) : null;

  // Accesos rápidos, según lo que puede hacer el cargo
  const accesos = [
    puede("comandas:escribir") && { a: "/comandas/nueva", icono: "add", texto: "Nueva comanda", principal: true },
    verComandas && { a: "/comandas", icono: "receipt_long", texto: "Comandas" },
    verCaja && { a: cajaAbierta ? `/finanzas/cajas/${cajaAbierta.id_caja}` : "/finanzas/cajas", icono: "point_of_sale", texto: cajaAbierta ? "Caja abierta" : "Caja" },
    puede("reportes:leer") && { a: "/reportes", icono: "bar_chart", texto: "Reportes" },
  ].filter(Boolean);

  const momento = saludo(ahora.getHours());

  return (
    <div className="inicio inicio--renovado">
      <header className="inicio-banner">
        <div className="inicio-banner-texto">
          <span className="inicio-banner-etiqueta">Peña folclórica · Restaurante · Salta</span>
          <div className="inicio-saludo">
            <span className="inicio-saludo-icono" aria-hidden="true">
              <Icono nombre={momento.icono} />
            </span>
            <div>
              <h1>¡Hola, {nombre}!</h1>
              <p className="inicio-saludo-frase">{momento.frase}</p>
            </div>
          </div>
          <p className="inicio-banner-fecha-texto">
            <Icono nombre="calendar_today" />
            <span>
              {fecha} · {horaCorta(ahora)}
            </span>
          </p>
        </div>
        {accesos.length > 0 && (
          <nav className="inicio-accesos" aria-label="Accesos rápidos">
            {accesos.map((x) => (
              <Link key={x.a} to={x.a} className={`inicio-acceso ${x.principal ? "principal" : ""}`}>
                <Icono nombre={x.icono} /> {x.texto}
              </Link>
            ))}
          </nav>
        )}
      </header>

      <Alerta>{error}</Alerta>
      {!resumen && !error && <Cargando />}
      {resumen && (
        <section className="inicio-indicadores" aria-label="Indicadores del día">
          {verCaja && cajas.datos && (
            <Indicador
              a="/finanzas/ventas"
              icono="payments"
              tono="verde"
              nombre="Ventas de hoy"
              valor={pesos(resumen.ventas_hoy)}
              extra={<Tendencia hoy={resumen.ventas_hoy} ayer={resumen.ventas_ayer} />}
              detalle={
                Number(resumen.cobros_hoy)
                  ? `${plural(resumen.cobros_hoy, "cobro")} · caja ${cajaAbierta ? "abierta" : "cerrada"}`
                  : cajaAbierta
                    ? `Caja abierta desde las ${horaCorta(cajaAbierta.fecha_apertura)}`
                    : "Caja cerrada"
              }
            />
          )}
          {verComandas && (
            <>
              <Indicador
                a="/comandas"
                icono="receipt_long"
                nombre="Comandas de hoy"
                valor={resumen.comandas_hoy}
                detalle={resumen.comandas_hoy ? `Ticket promedio ${pesos(resumen.ticket_promedio)}` : "Todavía no se tomaron pedidos"}
              />
              <Indicador
                a="/comandas?estado=entregado"
                icono="hourglass_top"
                tono="ambar"
                nombre="Por cobrar"
                valor={pesos(resumen.por_cobrar_monto)}
                detalle={`${resumen.por_cobrar_cantidad} ${resumen.por_cobrar_cantidad === 1 ? "entregada" : "entregadas"} sin cobrar · ${resumen.comandas_pendientes} sin entregar`}
              />
            </>
          )}
          {/* La ocupación de mesas ya está en el panel de abajo: acá no se repite */}
          {verProductos && (
            <Indicador a="/inventario" icono="inventory_2" tono="azul" nombre="Productos" valor={resumen.productos} detalle="Platos y bebidas disponibles" />
          )}
        </section>
      )}

      <div className={`inicio-cuerpo ${verComandas || verCaja ? "" : "inicio-cuerpo--simple"}`}>
        <div className="inicio-principal">
          {verCaja && resumen?.ventas_semana && <VentasSemana dias={resumen.ventas_semana} />}

          {verComandas && (
            <section className="inicio-panel inicio-comandas" aria-labelledby="titulo-comandas">
              <CabeceraPanel
                id="titulo-comandas"
                icono="receipt_long"
                titulo="Comandas activas"
                texto={
                  activas.length > recientes.length ? `Las ${recientes.length} más recientes de ${activas.length} sin cobrar` : `${activas.length} sin cobrar`
                }
                a="/comandas"
                enlace="Ver todas"
              />
              {!comandas.datos ? (
                <Cargando />
              ) : recientes.length ? (
                <div className="inicio-tabla-contenedor">
                  <table className="inicio-tabla">
                    <thead>
                      <tr>
                        <th scope="col">Mesa</th>
                        <th scope="col">Mozo</th>
                        <th scope="col">Hora</th>
                        <th scope="col" className="inicio-num">
                          Total
                        </th>
                        <th scope="col">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recientes.map((c) => (
                        <tr key={c.id_comanda}>
                          <td>
                            <Link to={`/comandas/${c.id_comanda}`} className="inicio-mesa">
                              <span className="inicio-mesa-numero">{c.mesa_numero}</span>
                              <span>
                                Mesa {c.mesa_numero}
                                <span className="inicio-secundario">N.º {c.id_comanda}</span>
                              </span>
                            </Link>
                          </td>
                          <td>{c.mozo}</td>
                          <td>{horaCorta(c.fecha_hora)}</td>
                          <td className="inicio-num">{pesos(c.total_comanda)}</td>
                          <td>
                            <span className={`inicio-estado inicio-estado--${c.estado_comanda}`}>{c.estado_nombre}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Vacio icono="receipt_long" titulo="No hay comandas activas" texto="Cuando se tome un pedido va a aparecer acá hasta que se cobre." />
              )}
            </section>
          )}
        </div>

        <div className="inicio-lateral">
          {verMesas && (
            <section className="inicio-panel" aria-labelledby="titulo-mesas">
              <CabeceraPanel
                id="titulo-mesas"
                icono="table_restaurant"
                tono="azul"
                titulo="Estado de mesas"
                texto={`${plural(ocupadas, "ocupada")} · ${plural(disponibles, "disponible")}`}
                a="/mesas"
                enlace="Ver mesas"
              />
              {!mesas.datos ? (
                <Cargando />
              ) : zonas.length ? (
                <ul className="inicio-zonas">
                  {zonas.map((z) => (
                    <li key={z.nombre}>
                      <div className="inicio-zona-titulo">
                        <strong>{z.nombre}</strong>
                        <span>
                          {z.ocupadas} de {z.total} ocupadas
                        </span>
                      </div>
                      <div className="inicio-barra" role="img" aria-label={`${z.nombre}: ${z.ocupadas} ocupadas y ${z.disponibles} disponibles`}>
                        <div className="inicio-barra-relleno" style={{ width: `${z.porcentaje}%` }} />
                      </div>
                      <div className="inicio-zona-detalle">
                        <span>
                          <i className="inicio-punto inicio-punto--ocupada" />
                          {plural(z.ocupadas, "ocupada")}
                        </span>
                        <span>
                          <i className="inicio-punto" />
                          {plural(z.disponibles, "disponible")}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <Vacio icono="table_restaurant" titulo="Todavía no hay mesas cargadas" />
              )}
            </section>
          )}

          <section className="inicio-panel" aria-labelledby="titulo-avisos">
            <CabeceraPanel
              id="titulo-avisos"
              icono="notifications"
              tono="rojo"
              titulo="Avisos"
              texto={avisos.datos?.sin_leer ? `${avisos.datos.sin_leer} sin leer` : "Notificaciones sin leer"}
              a="/notificaciones"
              enlace="Ver todos"
            />
            {!avisos.datos ? (
              <Cargando />
            ) : avisos.datos.resultados.length ? (
              <ul className="inicio-avisos">
                {avisos.datos.resultados.map((aviso) => (
                  <li key={aviso.id}>
                    <Icono nombre={ICONO_AVISO[aviso.tipo] || "notifications"} className="inicio-aviso-icono" />
                    <div>
                      <strong>{aviso.tipo_nombre}</strong>
                      <p>{aviso.mensaje.length > 110 ? `${aviso.mensaje.slice(0, 109)}…` : aviso.mensaje}</p>
                      <span className="inicio-secundario">{diaYHora(aviso.fecha)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <Vacio icono="notifications_off" titulo="No hay avisos sin leer" />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
