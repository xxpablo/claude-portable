import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Medidas } from '../types'

// Temperaturas y uso del equipo. Primero LibreHardwareMonitor (con su servidor web activo);
// si no está, el lanzador de Claude Portable, que mide CPU y RAM por su cuenta.
const LHM = 'http://localhost:8085'
const REINTENTO_MS = 60_000

type Nodo = { Text?: string; Type?: string; SensorId?: string; Value?: string; Children?: Nodo[] }
type Clave = 'tempCpu' | 'tempGpu' | 'cpu' | 'ram'

const medidas = atom({ plugin: 'cabecera', key: 'medidas' } as const, {} as Medidas)

let sensores: Partial<Record<Clave, string>> | undefined
let proximoIntento = 0
let anterior: { libre: number; total: number } | undefined

export async function anotar($: EngineInterface, nuevas: Medidas): Promise<void> {
  const antes = await read($, medidas)
  const claves = Object.keys(nuevas) as (keyof Medidas)[]
  if (claves.some(k => nuevas[k] !== antes[k])) await update($, medidas, m => ({ ...m, ...nuevas }))
}

// Elige una sola vez los sensores que interesan, para no pedir los 100 KB del árbol cada vez.
export function elegir(raiz: Nodo): Partial<Record<Clave, string>> {
  const todos: Nodo[] = []
  const recorrer = (n: Nodo) => {
    if (n.SensorId) todos.push(n)
    n.Children?.forEach(recorrer)
  }
  recorrer(raiz)
  const id = (equipo: RegExp, tipo: string, ...nombres: RegExp[]) => {
    const lista = todos.filter(n => equipo.test(n.SensorId!) && n.Type === tipo)
    for (const nombre of nombres) {
      const n = lista.find(n => nombre.test(n.Text ?? ''))
      if (n) return n.SensorId
    }
    return undefined
  }
  return {
    tempCpu: id(/^\/[a-z]*cpu\//, 'Temperature', /package/i, /tctl|tdie/i, /core max/i),
    tempGpu: id(/^\/gpu/, 'Temperature', /gpu core|^core/i, /./),
    cpu: id(/^\/[a-z]*cpu\//, 'Load', /cpu total/i),
    ram: id(/^\/ram\//, 'Load', /^memory$/i),
  }
}

async function json($: EngineInterface, ruta: string): Promise<unknown> {
  const r = await $.http.fetch(LHM + ruta, { headers: { Accept: 'application/json' } })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return JSON.parse(r.text)
}

async function desdeLhm($: EngineInterface): Promise<Medidas> {
  sensores ??= elegir((await json($, '/data.json')) as Nodo)
  if (!sensores.cpu) throw new Error('sin sensores')
  const valor = async (id?: string) => {
    if (!id) return undefined
    const { value } = (await json($, `/Sensor?action=Get&id=${encodeURIComponent(id)}`)) as { value?: unknown }
    return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : undefined
  }
  const [tempCpu, tempGpu, cpu, ram] = await Promise.all(
    [sensores.tempCpu, sensores.tempGpu, sensores.cpu, sensores.ram].map(valor),
  )
  // LibreHardwareMonitor da 0° cuando no puede leer el sensor.
  return { tempCpu: tempCpu || undefined, tempGpu: tempGpu || undefined, cpu, ram }
}

// Responde "libre total ram tempCpu tempGpu"; libre y total son contadores acumulados.
async function desdeLanzador($: EngineInterface): Promise<Medidas> {
  const lanzador = (await $.env.get('CLAUDE_PORTABLE_ACTIVO')) && (await $.env.get('BROWSER'))
  if (!lanzador) return { tempCpu: undefined, tempGpu: undefined, cpu: undefined, ram: undefined }
  const r = await $.process.run([lanzador, '--medir'])
  const [libre = NaN, total = NaN, ram, tempCpu, tempGpu] = r.stdout.trim().split(' ').map(Number)
  const lapso = anterior ? total - anterior.total : 0
  const cpu = lapso > 0 ? Math.round(100 * (1 - (libre - anterior!.libre) / lapso)) : undefined
  anterior = { libre, total }
  const ok = (n?: number) => (n !== undefined && Number.isFinite(n) ? Math.round(n) : undefined)
  return { tempCpu: ok(tempCpu), tempGpu: ok(tempGpu), cpu: ok(cpu), ram: ok(ram) }
}

export async function medir($: EngineInterface): Promise<void> {
  const ahora = await $.clock.now()
  if (sensores || ahora >= proximoIntento) {
    try {
      return await anotar($, await desdeLhm($))
    } catch {
      sensores = undefined
      const esPortable = await $.env.get('CLAUDE_PORTABLE_ACTIVO')
      proximoIntento = esPortable ? ahora + REINTENTO_MS : 0
    }
  }
  try {
    await anotar($, await desdeLanzador($))
  } catch {}
}
