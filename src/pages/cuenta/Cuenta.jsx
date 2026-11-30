// Pantallas de la cuenta: Mi perfil (MiPerfil.jsx), Cambiar contraseña y Mis permisos.
// Las tres comparten la cabecera café con el usuario y las pestañas para pasar de una a otra,
// con el mismo estilo que el menú de usuario.
import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";

import { Icono } from "../../components/Icono";
import { Notificar } from "../../components/Mensajes";
import { useAuth } from "../../context/AuthContext";
import { api, mensajeDeError } from "../../services/api";
import "../../perfil.css";

function iniciales(nombre = "") {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  return ((partes[0]?.[0] || "") + (partes[1]?.[0] || "")).toUpperCase() || "?";
}

const PESTANIAS = [
  { a: "/cuenta/perfil", icono: "person", texto: "Mi perfil" },
  { a: "/cuenta/contrasena", icono: "key", texto: "Contraseña" },
  { a: "/cuenta/permisos", icono: "verified_user", texto: "Mis permisos" },
];

// Cabecera café con avatar, nombre, usuario y cargo; "extra" agrega datos (ej. desde cuándo trabaja)
export function CabeceraCuenta({ nombre, usuario, cargo, extra }) {
  return (
    <>
      <section className="cuenta-cabecera" aria-labelledby="cuenta-nombre">
        <span className="cuenta-cabecera-avatar" aria-hidden="true">
          {iniciales(nombre || usuario)}
        </span>
        <div className="cuenta-cabecera-texto">
          <h1 id="cuenta-nombre">{nombre || usuario}</h1>
          <div className="cuenta-cabecera-meta">
            <span className="cuenta-cargo">
              <Icono nombre="badge" /> {cargo || "Sin cargo"}
            </span>
            <span>@{usuario}</span>
            {extra}
          </div>
        </div>
      </section>
      <nav className="cuenta-pestanias" aria-label="Mi cuenta">
        {PESTANIAS.map((p) => (
          <NavLink key={p.a} to={p.a} className="cuenta-pestania">
            <Icono nombre={p.icono} /> {p.texto}
          </NavLink>
        ))}
      </nav>
    </>
  );
}

function CabeceraDelUsuario() {
  const { usuario } = useAuth();
  return <CabeceraCuenta nombre={usuario?.nombre} usuario={usuario?.usuario} cargo={usuario?.cargo} />;
}

// Campo de contraseña con el ojito para mostrarla
function CampoClave({ id, etiqueta, valor, onCambiar, autoComplete, autoFocus, ayuda }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="clave-grupo">
      <label htmlFor={id}>{etiqueta}</label>
      <div className="clave-entrada">
        <Icono nombre="lock" className="clave-candado" />
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          required
          value={valor}
          onChange={(e) => onCambiar(e.target.value)}
        />
        <button type="button" className="clave-ojo" aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"} aria-pressed={visible} onClick={() => setVisible(!visible)}>
          <Icono nombre={visible ? "visibility" : "visibility_off"} />
        </button>
      </div>
      {ayuda}
    </div>
  );
}

// Las mismas reglas que valida Django al guardar (empleados/forms.py, validar_clave_segura)
const REGLAS = [
  { texto: "Al menos 8 caracteres", cumple: (c) => c.length >= 8 },
  { texto: "Una letra mayúscula", cumple: (c) => /[A-ZÁÉÍÓÚÑ]/.test(c) },
  { texto: "Un número", cumple: (c) => /[0-9]/.test(c) },
  { texto: "Un carácter especial (ej. ! @ # $)", cumple: (c) => /[^A-Za-zÁÉÍÓÚÑáéíóúñ0-9]/.test(c) },
];

// Barrita de seguridad: cuántas reglas cumple la contraseña nueva
const NIVELES = ["Muy débil", "Débil", "Regular", "Buena", "Segura"];

export function CambiarContrasena() {
  const { usuario, iniciarSesion } = useAuth();
  const navegar = useNavigate();
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);

  const cumplidas = REGLAS.filter((r) => r.cumple(nueva)).length;
  const coinciden = confirmar !== "" && nueva === confirmar;

  const enviar = async (evento) => {
    evento.preventDefault();
    setError("");
    if (nueva !== confirmar) return setError("Las contraseñas nuevas no coinciden.");
    setEnviando(true);
    try {
      await api.post("/perfil/contrasena/", { actual, nueva, confirmar });
      await iniciarSesion(usuario.usuario, nueva);
      setActual("");
      setNueva("");
      setConfirmar("");
      setAviso("Tu contraseña se actualizó correctamente.");
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="vista-cuenta">
      <Notificar tipo="success" texto={aviso} onListo={() => setAviso("")} />
      <CabeceraDelUsuario />

      <div className="cuenta-dos-columnas">
        <section className="cuenta-panel" aria-labelledby="titulo-clave">
          <header className="cuenta-panel-cabecera">
            <span className="cuenta-panel-icono">
              <Icono nombre="key" />
            </span>
            <div>
              <h2 id="titulo-clave">Cambiar contraseña</h2>
              <p>Elegí una contraseña que solo vos conozcas.</p>
            </div>
          </header>

          <form className="clave-formulario" onSubmit={enviar} noValidate>
            {error && (
              <p className="cuenta-alerta" role="alert">
                <Icono nombre="error" /> {error}
              </p>
            )}
            <CampoClave id="clave-actual" etiqueta="Contraseña actual" valor={actual} onCambiar={setActual} autoComplete="current-password" autoFocus />
            <CampoClave
              id="clave-nueva"
              etiqueta="Nueva contraseña"
              valor={nueva}
              onCambiar={setNueva}
              autoComplete="new-password"
              ayuda={
                nueva && (
                  <div className={`clave-fuerza nivel-${cumplidas}`} aria-live="polite">
                    <span className="clave-fuerza-barra">
                      <span style={{ width: `${Math.max(cumplidas, 0.5) * 25}%` }} />
                    </span>
                    <small>{NIVELES[cumplidas]}</small>
                  </div>
                )
              }
            />
            <CampoClave
              id="clave-confirmar"
              etiqueta="Repetí la nueva contraseña"
              valor={confirmar}
              onCambiar={setConfirmar}
              autoComplete="new-password"
              ayuda={
                confirmar && (
                  <small className={coinciden ? "clave-coincide" : "clave-no-coincide"}>
                    <Icono nombre={coinciden ? "check_circle" : "cancel"} /> {coinciden ? "Las contraseñas coinciden" : "Todavía no coinciden"}
                  </small>
                )
              }
            />
            <div className="cuenta-botones-fila">
              <button type="button" className="btn btn-outline-secondary" onClick={() => navegar("/cuenta/perfil")}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-marca" disabled={enviando}>
                <Icono nombre="save" /> {enviando ? "Guardando..." : "Actualizar contraseña"}
              </button>
            </div>
          </form>
        </section>

        {/* Lo que tiene que tener: se va tildando mientras se escribe */}
        <aside className="cuenta-panel cuenta-requisitos" aria-labelledby="titulo-requisitos">
          <h2 id="titulo-requisitos">
            <Icono nombre="checklist" /> La nueva contraseña debe tener
          </h2>
          <ul>
            {REGLAS.map((r) => {
              const ok = r.cumple(nueva);
              return (
                <li key={r.texto} className={ok ? "cumple" : ""}>
                  <Icono nombre={ok ? "check_circle" : "radio_button_unchecked"} /> {r.texto}
                </li>
              );
            })}
          </ul>
          <p className="cuenta-consejo">
            <Icono nombre="tips_and_updates" />
            No la compartas con nadie, y cerrá sesión si usás una computadora del local que comparten otros.
          </p>
        </aside>
      </div>
    </div>
  );
}

// Los mismos módulos e íconos que "Mis permisos" de Django, más los de finanzas
const MODULOS = [
  ["platos", "Platos", "restaurant"],
  ["bebidas", "Bebidas", "local_bar"],
  ["ingredientes", "Ingredientes", "grocery"],
  ["categorias", "Categorías", "category"],
  ["empleados", "Empleados", "groups"],
  ["cargos", "Cargos", "badge"],
  ["mesas", "Mesas", "table_restaurant"],
  ["comandas", "Comandas", "receipt_long"],
  ["caja", "Caja", "point_of_sale"],
  ["ventas", "Ventas", "payments"],
  ["reportes", "Reportes", "bar_chart"],
  ["auditoria", "Auditoría", "history"],
];
const ACCIONES = [
  ["leer", "Ver"],
  ["escribir", "Crear"],
  ["modificar", "Editar"],
  ["eliminar", "Eliminar"],
];

export function MisPermisos() {
  const { usuario, puede } = useAuth();
  const esAdmin = usuario.nivel >= 5;
  const modulos = MODULOS.map(([modulo, nombre, icono]) => ({
    modulo,
    nombre,
    icono,
    acciones: ACCIONES.map(([accion, etiqueta]) => ({ accion, etiqueta, si: puede(`${modulo}:${accion}`) })),
  }));
  const conAcceso = modulos.filter((m) => m.acciones.some((a) => a.si)).length;
  const completos = modulos.filter((m) => m.acciones.every((a) => a.si)).length;

  return (
    <div className="vista-cuenta">
      <CabeceraDelUsuario />

      {/* Resumen del cargo */}
      <section className="permisos-resumen" aria-label="Resumen de permisos">
        <div className="permisos-resumen-cargo">
          <span className="cuenta-panel-icono">
            <Icono nombre="workspace_premium" />
          </span>
          <div>
            <strong>{usuario.cargo || "Sin cargo asignado"}</strong>
            <small>
              {esAdmin
                ? "Acceso completo al sistema."
                : usuario.cargo
                  ? "Si necesitás otro permiso, pedíselo a un administrador."
                  : "Pedile a un administrador que te asigne un cargo."}
            </small>
          </div>
        </div>
        <div className="permisos-resumen-dato">
          <strong>{usuario.nivel ?? "—"}</strong>
          <span>Nivel de acceso</span>
        </div>
        <div className="permisos-resumen-dato">
          <strong>
            {conAcceso}/{MODULOS.length}
          </strong>
          <span>Módulos con acceso</span>
        </div>
        <div className="permisos-resumen-dato">
          <strong>{completos}</strong>
          <span>Con todos los permisos</span>
        </div>
      </section>

      {/* Un cuadrito por módulo con sus cuatro acciones */}
      <ul className="permisos-grilla">
        {modulos.map((m) => {
          const alguno = m.acciones.some((a) => a.si);
          return (
            <li key={m.modulo} className={`permisos-modulo-tarjeta ${alguno ? "" : "sin-acceso"}`}>
              <header>
                <span className="cuenta-panel-icono">
                  <Icono nombre={m.icono} />
                </span>
                <strong>{m.nombre}</strong>
                {!alguno && <span className="permisos-sin">Sin acceso</span>}
              </header>
              <div className="permisos-acciones-grilla">
                {m.acciones.map((a) => (
                  <span key={a.accion} className={`permiso-accion ${a.si ? "si" : "no"}`}>
                    <Icono nombre={a.si ? "check_circle" : "block"} /> {a.etiqueta}
                    <span className="visually-hidden">{a.si ? ": permitido" : ": no permitido"}</span>
                  </span>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
