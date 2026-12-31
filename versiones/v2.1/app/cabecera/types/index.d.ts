export type Datos = { version: string; modelo: string; plan: string; carpeta: string }

declare module 'claude-code' {
  interface PluginState {
    cabecera: { datos: Datos }
  }
}
