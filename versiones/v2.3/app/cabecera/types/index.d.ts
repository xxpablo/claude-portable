export type Datos = { version: string; modelo: string; plan: string; carpeta: string }
/** Grados y porcentajes enteros; sin valor cuando el equipo no da el dato. */
export type Medidas = { tempCpu?: number; tempGpu?: number; cpu?: number; ram?: number; tokens?: number }

/** Un fotograma de la mascota. */
export type Cara = { filas: string[]; color: string; texto: string }

declare module 'claude-code' {
  interface PluginState {
    cabecera: { datos: Datos; medidas: Medidas; cara: Cara | null }
  }
}
