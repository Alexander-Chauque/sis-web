// Inicio de sesión, igual al de Django (templates/login.html y static/css/login.css):
// la marca sobre la foto de la peña a la izquierda y la tarjeta con el formulario a la derecha.
import { useState } from "react";
import { Navigate } from "react-router-dom";

import "../login.css";
import { Cargando } from "../components/Cargando";
import { Icono } from "../components/Icono";
import { useAuth } from "../context/AuthContext";
import { api, mensajeDeError, tokens, URL_BASE } from "../services/api";
import { AYUDA_CLAVE } from "../utils/formato";

const ANIO = new Date().getFullYear();

// Lo que se hace en el sistema, sobre la foto
const RASGOS = [
  { icono: "receipt_long", texto: "Comandas y mesas al instante" },
  { icono: "point_of_sale", texto: "Caja y cobros del día" },
  { icono: "bar_chart", texto: "Reportes y estadísticas" },
];

function CampoClave({ id, etiqueta, valor, onCambiar, autoComplete, autoFocus }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="grupo-campo">
      <label htmlFor={id}>{etiqueta}</label>
      <div className="input-con-icono">
        <Icono nombre="lock" />
        <input
          id={id}
          type={visible ? "text" : "password"}
          placeholder="••••••••"
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          required
          value={valor}
          onChange={(e) => onCambiar(e.target.value)}
        />
        <button type="button" className="toggle-password" aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setVisible(!visible)}>
          <Icono nombre={visible ? "visibility" : "visibility_off"} />
        </button>
      </div>
    </div>
  );
}

function AlertaLogin({ texto, onCerrar }) {
  if (!texto) return null;
  return (
    <div className="alerta alerta-error" role="alert">
      <Icono nombre="error" />
      <span className="alerta-texto">{texto}</span>
      <button type="button" className="alerta-cerrar" aria-label="Cerrar" onClick={onCerrar}>
        <Icono nombre="close" />
      </button>
    </div>
  );
}

export default function Login() {
  const { usuario, cargando, iniciarSesion } = useAuth();
  const [identificador, setIdentificador] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [recordar, setRecordar] = useState(false);
  // Con una contraseña temporal, primero hay que elegir una nueva
  const [debeCambiar, setDebeCambiar] = useState(false);
  const [nueva, setNueva] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  if (cargando) return <Cargando />;
  if (usuario) return <Navigate to="/" replace />;

  const entrar = async (clave) => {
    tokens.recordar(recordar);
    await iniciarSesion(identificador.trim(), clave);
  };

  const enviar = async (evento) => {
    evento.preventDefault();
    setError("");
    setEnviando(true);
    try {
      await entrar(contrasena);
    } catch (e) {
      if (e.response?.data?.codigo === "debe_cambiar_contrasena") setDebeCambiar(true);
      else setError(mensajeDeError(e));
      setEnviando(false);
    }
  };

  const cambiarYEntrar = async (evento) => {
    evento.preventDefault();
    setError("");
    if (nueva !== confirmar) return setError("Las contraseñas nuevas no coinciden.");
    setEnviando(true);
    try {
      await api.post("/token/cambiar-clave/", { username: identificador.trim(), password: contrasena, nueva, confirmar });
      await entrar(nueva);
    } catch (e) {
      setError(mensajeDeError(e));
      setEnviando(false);
    }
  };

  return (
    <div className="vista-login login-nuevo">
      <div className="login-pantalla">
        {/* Izquierda: la foto de la peña en tonos café, con el logo y lo que se hace en el sistema */}
        <aside className="login-foto">
          <div className="login-marca">
            <img src="/img/logo.png" alt="Los Cardones" className="logo-marca" />
            <p className="slogan">SABORES QUE NOS UNEN</p>
            <p className="marca-frase">Tradición, música y gastronomía del norte argentino</p>
          </div>
          <ul className="login-rasgos">
            {RASGOS.map((r) => (
              <li key={r.texto}>
                <Icono nombre={r.icono} /> {r.texto}
              </li>
            ))}
          </ul>
          <p className="login-direccion">
            <Icono nombre="location_on" />
            Balcarce 922 · Salta
          </p>
        </aside>

        {/* Derecha: panel blanco con el formulario */}
        <main className="login-lado">
          <div className="login-caja">
            <img src="/img/logo-claro.png" alt="Los Cardones" className="login-logo-claro" />
            <span className="login-acceso">
              <Icono nombre="verified_user" /> Acceso exclusivo para el personal
            </span>

            <div className="form-contenido">
              <h1>
                {debeCambiar ? (
                  "Nueva contraseña"
                ) : (
                  <>
                    ¡Hola de nuevo! <Icono nombre="waving_hand" className="login-mano" />
                  </>
                )}
              </h1>
              <p className="subtitulo">
                {debeCambiar ? "Tu contraseña es temporal. Antes de continuar, elegí una nueva." : "Ingresá tus datos para continuar con Los Cardones."}
              </p>

              {debeCambiar ? (
                <form onSubmit={cambiarYEntrar}>
                  <AlertaLogin texto={error} onCerrar={() => setError("")} />
                  <CampoClave id="nueva" etiqueta="Contraseña nueva" valor={nueva} onCambiar={setNueva} autoComplete="new-password" autoFocus />
                  <p className="ayuda-clave">{AYUDA_CLAVE}</p>
                  <CampoClave id="confirmar" etiqueta="Repetí la contraseña nueva" valor={confirmar} onCambiar={setConfirmar} autoComplete="new-password" />
                  <button type="submit" className="btn-login" disabled={enviando}>
                    <Icono nombre="save" /> {enviando ? "Guardando..." : "Guardar e ingresar"}
                  </button>
                  <button
                    type="button"
                    className="btn-volver-login"
                    onClick={() => {
                      setDebeCambiar(false);
                      setContrasena("");
                      setError("");
                    }}
                  >
                    <Icono nombre="arrow_back" /> Volver
                  </button>
                </form>
              ) : (
                <form onSubmit={enviar}>
                  <AlertaLogin texto={error} onCerrar={() => setError("")} />

                  {/* Campo: correo o usuario */}
                  <div className="grupo-campo">
                    <label htmlFor="identificador">Correo electrónico</label>
                    <div className="input-con-icono">
                      <Icono nombre="mail" />
                      <input
                        id="identificador"
                        placeholder="ejemplo@correo.com"
                        autoComplete="username"
                        autoFocus
                        required
                        maxLength={254}
                        value={identificador}
                        onChange={(e) => setIdentificador(e.target.value)}
                      />
                    </div>
                  </div>

                  <CampoClave id="contrasena" etiqueta="Contraseña" valor={contrasena} onCambiar={setContrasena} autoComplete="current-password" />

                  {/* Recordar y olvidé contraseña */}
                  <div className="opciones-extra">
                    <label className="recordar">
                      <input type="checkbox" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} />
                      <span>Recordar sesión</span>
                    </label>
                    {/* La recuperación por correo la hace Django: el enlace del correo abre sus páginas */}
                    <a href={`${URL_BASE}/password-reset/`} className="olvide">
                      ¿Olvidaste tu contraseña?
                    </a>
                  </div>

                  <button type="submit" className="btn-login" disabled={enviando}>
                    <Icono nombre="login" /> {enviando ? "Ingresando..." : "Iniciar sesión"}
                  </button>
                </form>
              )}

              <div className="ayuda-admin">
                <Icono nombre="support_agent" />
                <p>Si tenés problemas para acceder, contactá con el administrador del sistema.</p>
              </div>
            </div>
          </div>
          <p className="login-pie">© {ANIO} Peña Los Cardones · Sistema de gestión gastronómica</p>
        </main>
      </div>
    </div>
  );
}
