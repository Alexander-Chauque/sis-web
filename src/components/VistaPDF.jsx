// Vista previa de un PDF (reportes y auditoría): se muestra antes de descargarlo,
// con Imprimir, Descargar y Cerrar. El PDF llega de Django como archivo (blob).
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { Icono } from "./Icono";

// pdf: { url (URL.createObjectURL del blob), nombre (del archivo al descargar), titulo }
export function VistaPDF({ pdf, onCerrar }) {
  const marco = useRef(null);
  const ventana = useRef(null);
  const cerrar = useRef(onCerrar);
  useEffect(() => {
    cerrar.current = onCerrar;
  });

  useEffect(() => {
    const alPresionar = (evento) => evento.key === "Escape" && cerrar.current();
    document.addEventListener("keydown", alPresionar);
    document.body.classList.add("modal-open");
    ventana.current?.focus();
    return () => {
      document.removeEventListener("keydown", alPresionar);
      document.body.classList.remove("modal-open");
    };
  }, []);

  // Al cerrar se libera el archivo de la memoria del navegador
  useEffect(() => () => URL.revokeObjectURL(pdf.url), [pdf.url]);

  const imprimir = () => {
    try {
      marco.current.contentWindow.focus();
      marco.current.contentWindow.print();
    } catch {
      // Si el navegador no deja imprimir desde el marco, se abre en otra pestaña
      window.open(pdf.url, "_blank", "noopener");
    }
  };

  const descargar = () => {
    const enlace = document.createElement("a");
    enlace.href = pdf.url;
    enlace.download = pdf.nombre;
    enlace.click();
  };

  return createPortal(
    <>
      <div
        className="modal d-block vista-pdf"
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-vista-pdf"
        onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}
      >
        <div className="modal-dialog modal-dialog-centered modal-xl">
          <div className="modal-content" ref={ventana} tabIndex={-1}>
            <div className="modal-header">
              <div className="modal-icono" aria-hidden="true">
                <Icono nombre="picture_as_pdf" />
              </div>
              <div className="modal-titulos">
                <h2 className="modal-title" id="titulo-vista-pdf">
                  {pdf.titulo}
                </h2>
                <p className="modal-subtitulo">Vista previa</p>
              </div>
              <button type="button" className="btn-cerrar-modal" aria-label="Cerrar" onClick={onCerrar}>
                <Icono nombre="close" />
              </button>
            </div>
            <div className="modal-body vista-pdf-cuerpo">
              <iframe ref={marco} src={pdf.url} title={pdf.titulo} className="vista-pdf-marco" />
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-outline-secondary" onClick={onCerrar}>
                Cerrar
              </button>
              <button type="button" className="btn btn-outline-secondary" onClick={descargar}>
                <Icono nombre="download" /> Descargar
              </button>
              <button type="button" className="btn btn-marca" onClick={imprimir}>
                <Icono nombre="print" /> Imprimir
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

// Lee el error de Django cuando se pidió un archivo: con responseType "blob" llega como archivo
export async function errorDeArchivo(error) {
  const datos = error.response?.data;
  if (datos instanceof Blob) {
    try {
      error.response.data = JSON.parse(await datos.text());
    } catch {
      // No era JSON: queda el mensaje general
    }
  }
  return error;
}
