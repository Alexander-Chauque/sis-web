// Analítica (Parcial Nº 2, módulo M1) como pestaña de Reportes.
// Los gráficos los arma Django con pandas, numpy y matplotlib (GET /api/reportes/analitica/)
// y llegan como PNG en base64; acá se muestran con sus filtros y el resumen.
import { useEffect, useState } from "react";

import { Icono } from "../../components/Icono";
import { Notificar } from "../../components/Mensajes";
import { api, mensajeDeError } from "../../services/api";
import { fechaISO } from "../../utils/formato";

// Armar los gráficos tarda unos segundos: más tiempo que el resto de los pedidos
const ESPERA = 60000;

const haceUnAnio = () => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 1);
  return fechaISO(d);
};

const entero = (n) => Number(n || 0).toLocaleString("es-AR");
// Montos redondeados ("$ 13.841.900"): con centavos no entran en la tarjeta
const pesos = (n) => `$ ${Math.round(Number(n) || 0).toLocaleString("es-AR")}`;

export default function Analitica() {
  const [borrador, setBorrador] = useState({ fecha_desde: haceUnAnio(), fecha_hasta: fechaISO(), mozo: "", objetivo: "" });
  const [filtros, setFiltros] = useState(borrador);
  // "pedido" dice a qué filtros corresponde lo que hay en pantalla: si no son los actuales, se está cargando
  const clave = JSON.stringify(filtros);
  const [respuesta, setRespuesta] = useState({ datos: null, pedido: null });
  const [error, setError] = useState("");
  const cargando = respuesta.pedido !== clave;
  const datos = respuesta.datos;

  useEffect(() => {
    const control = new AbortController();
    const params = Object.fromEntries(Object.entries(JSON.parse(clave)).filter(([, v]) => v !== ""));
    api
      .get("/reportes/analitica/", { params, signal: control.signal, timeout: ESPERA })
      .then(({ data }) => setRespuesta({ datos: data, pedido: clave }))
      .catch((e) => {
        if (control.signal.aborted) return;
        setError(mensajeDeError(e));
        setRespuesta((anterior) => ({ ...anterior, pedido: clave }));
      });
    return () => control.abort();
  }, [clave]);

  const filtrar = (evento) => {
    evento.preventDefault();
    if (borrador.fecha_desde && borrador.fecha_hasta && borrador.fecha_desde > borrador.fecha_hasta) {
      setError("La fecha desde no puede ser posterior a la fecha hasta.");
      return;
    }
    if (borrador.objetivo !== "" && !(Number(borrador.objetivo) > 0)) {
      setError("El objetivo mensual tiene que ser un número mayor a 0.");
      return;
    }
    setFiltros({ ...borrador });
  };

  const resumen = datos?.resumen;
  // El último es el tablero ejecutivo: va a lo ancho; los otros cuatro, en grilla
  const graficos = datos?.graficos || [];
  const tablero = graficos[graficos.length - 1];
  const resto = graficos.slice(0, -1);

  return (
    <>
      <Notificar texto={error} onListo={() => setError("")} />

      <div className="filtros-reportes filtros-consolidado no-imprimir">
        <form className="filtros-reportes-fechas" onSubmit={filtrar}>
          <div className="grupo-filtro">
            <label htmlFor="a-desde">Desde</label>
            <input id="a-desde" type="date" max={fechaISO()} value={borrador.fecha_desde} onChange={(e) => setBorrador({ ...borrador, fecha_desde: e.target.value })} />
          </div>
          <div className="grupo-filtro">
            <label htmlFor="a-hasta">Hasta</label>
            <input id="a-hasta" type="date" max={fechaISO()} value={borrador.fecha_hasta} onChange={(e) => setBorrador({ ...borrador, fecha_hasta: e.target.value })} />
          </div>
          <div className="grupo-filtro">
            <label htmlFor="a-mozo">Mozo</label>
            <select id="a-mozo" value={borrador.mozo} onChange={(e) => setBorrador({ ...borrador, mozo: e.target.value })}>
              <option value="">Todos</option>
              {(datos?.mozos || []).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="grupo-filtro">
            <label htmlFor="a-objetivo">Objetivo mensual</label>
            <input
              id="a-objetivo"
              type="number"
              min="1"
              step="1000"
              inputMode="numeric"
              placeholder="Automático"
              value={borrador.objetivo}
              onChange={(e) => setBorrador({ ...borrador, objetivo: e.target.value })}
            />
          </div>
          <button type="submit" className="btn btn-marca" disabled={cargando}>
            <Icono nombre="filter_alt" /> Filtrar
          </button>
        </form>
      </div>

      {cargando ? (
        <div className="analitica-cargando" role="status">
          <div className="spinner-border text-marca" aria-hidden="true" />
          <span>Armando los gráficos…</span>
        </div>
      ) : datos && !resumen ? (
        <div className="analitica-vacio">
          <Icono nombre="insights" />
          <span>No hay comandas pagadas en el período elegido.</span>
        </div>
      ) : resumen ? (
        <div className="area-reporte analitica">
          <div className="analitica-indicadores">
            <Indicador nombre="Comandas pagadas" valor={entero(resumen.comandas)} />
            <Indicador nombre="Facturación" valor={pesos(resumen.total)} />
            <Indicador nombre="Ticket promedio" valor={pesos(resumen.media)} />
            <Indicador nombre="Ticket mediano" valor={pesos(resumen.mediana)} />
            <Indicador nombre="Unidades vendidas" valor={entero(resumen.unidades)} />
            <Indicador nombre="Productos distintos" valor={entero(resumen.productos)} />
          </div>

          {tablero && <TarjetaPng grafico={tablero} ancho />}
          <div className="analitica-grilla">
            {resto.map((g) => (
              <TarjetaPng key={g.nombre} grafico={g} />
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

function Indicador({ nombre, valor }) {
  return (
    <div className="analitica-indicador">
      <span>{nombre}</span>
      <strong>{valor}</strong>
    </div>
  );
}

function TarjetaPng({ grafico, ancho }) {
  const src = `data:image/png;base64,${grafico.imagen}`;
  return (
    <section className={`tarjeta-top analitica-grafico ${ancho ? "analitica-grafico--ancho" : ""}`}>
      <div className="titulo-top">
        <Icono nombre="insights" className="icono-naranja" />
        <h3>{grafico.titulo}</h3>
        <a className="analitica-descarga no-imprimir" href={src} download={grafico.nombre} title={`Descargar ${grafico.nombre}`}>
          <Icono nombre="download" /> PNG
        </a>
      </div>
      <img src={src} alt={grafico.titulo} loading="lazy" />
    </section>
  );
}
