import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import type { Cara } from '../types'
import { animoDe, dibujar, ESTILOS, mezclar, reaccion, REPOSO } from './cara'
import type { Animo } from './cara'

const REACCION_MS = 1600
const HERRAMIENTA_MS = 900
const FINAL_MS = 3000
const SUENO_MS = 3 * 60_000

const cara = atom({ plugin: 'cabecera', key: 'cara' } as const, null as Cara | null)

let animo: Animo = 'tranquilo'
let color = ESTILOS.tranquilo.color
let paso = 0
let vuelta = 0 // cada cambio de ánimo deja sin efecto los temporizadores anteriores
let siguiente: Animo | undefined // lo que toca cuando acabe una reacción breve
let hasta = 0
let trabajando = false
let quieto = false // la persona pidió menos movimiento
let reposoDesde = 0

async function pintar($: EngineInterface, parpadeo = false): Promise<void> {
  const e = ESTILOS[animo]
  const pose = { ...REPOSO, ...e.poses[quieto ? 0 : paso % e.poses.length] }
  if (parpadeo) pose.ojos = 'cerrados'
  color = quieto ? e.color : mezclar(color, e.color, 0.45)
  const texto = animo === 'dormido' ? 'z'.repeat(1 + (paso % 3)) : e.texto
  const nueva: Cara = { filas: dibujar(pose), color, texto }
  const antes = await read($, cara)
  if (JSON.stringify(antes) !== JSON.stringify(nueva)) await update($, cara, () => nueva)
}

function programar($: EngineInterface, ms: number, mia: number, fn: () => Promise<void>): void {
  $.clock.after(ms, async () => {
    if (mia === vuelta) await fn()
  })
}

async function girar($: EngineInterface, mia: number): Promise<void> {
  const ahora = await $.clock.now()
  if (mia !== vuelta) return
  if (hasta && ahora >= hasta) {
    const fin = siguiente ?? 'tranquilo'
    siguiente = undefined
    hasta = 0
    return cambiar($, fin)
  }
  await pintar($)
  if (mia !== vuelta) return

  if (animo === 'tranquilo') {
    if (color !== ESTILOS.tranquilo.color) return programar($, 120, mia, () => girar($, mia))
    if (ahora - reposoDesde > SUENO_MS) return cambiar($, 'dormido')
    // Parpadeo irregular, a veces doble.
    const espera = quieto ? 60_000 : 2500 + Math.random() * 3500
    const doble = Math.random() < 0.2
    return programar($, espera, mia, async () => {
      if (!quieto) {
        await pintar($, true)
        await $.clock.sleep(140)
        if (mia !== vuelta) return
        await pintar($)
        if (doble) {
          await $.clock.sleep(140)
          if (mia !== vuelta) return
          await pintar($, true)
          await $.clock.sleep(140)
          if (mia !== vuelta) return
        }
      }
      await girar($, mia)
    })
  }
  paso++
  const ms = quieto ? 1000 : ESTILOS[animo].ms
  programar($, hasta ? Math.min(ms, Math.max(1, hasta - ahora)) : ms, mia, () => girar($, mia))
}

async function cambiar($: EngineInterface, nuevo: Animo): Promise<void> {
  if (nuevo === 'tranquilo') reposoDesde = await $.clock.now()
  if (nuevo !== animo) paso = 0
  animo = nuevo
  await girar($, ++vuelta)
}

/** Un ánimo que dura hasta el siguiente cambio. Si hay una reacción en curso, espera a que termine. */
async function sentir($: EngineInterface, nuevo: Animo): Promise<void> {
  if (hasta) {
    siguiente = nuevo
    return
  }
  if (nuevo !== animo) await cambiar($, nuevo)
}

async function reaccionar($: EngineInterface, nuevo: Animo, despues: Animo, ms: number): Promise<void> {
  siguiente = despues
  hasta = (await $.clock.now()) + ms
  await cambiar($, nuevo)
}

/** La animación nunca debe retrasar ni romper lo que hace Claude. */
const suelto = (p: Promise<void>) => void p.catch(() => {})

/** Al abrir la sesión, saluda. */
export async function saludar($: EngineInterface): Promise<void> {
  try {
    quieto = (await $.settings.read({ key: 'prefersReducedMotion' })) === true
  } catch {}
  suelto(reaccionar($, 'feliz', 'tranquilo', 1200))
}

export function animar(on: On): void {
  on('prompt.submit', ($, e, next) => {
    // También reacciona a lo que se le escribe a mitad de un trabajo.
    if (!e.text.startsWith('/')) suelto(reaccionar($, reaccion(e.text), 'pensando', REACCION_MS))
    return next(e)
  })

  on('turn.start', ($, e, next) => {
    if (e.agentId === undefined) {
      trabajando = true
      suelto(sentir($, 'pensando'))
    }
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    // Se ve un mínimo de tiempo, para que las herramientas rápidas no sean un destello.
    if (e.agentId === undefined) suelto(reaccionar($, animoDe(e.tool), animoDe(e.tool), HERRAMIENTA_MS))
    const r = await next(e)
    if (e.agentId === undefined && trabajando) {
      if (r.isError === true || r.deny !== undefined) suelto(reaccionar($, 'error', 'pensando', 1200))
      else suelto(sentir($, 'pensando'))
    }
    return r
  })

  on('session.state', ($, e, next) => {
    if (e.status === 'waiting') suelto(sentir($, 'esperando'))
    else if (e.status === 'busy' && animo === 'esperando') suelto(sentir($, 'pensando'))
    return next(e)
  })

  on('turn.complete', ($, e, next) => {
    if (e.agentId === undefined) {
      trabajando = false
      const fin: Animo = e.reason === 'answer' ? 'feliz' : e.reason === 'aborted' ? 'sorprendido' : 'error'
      suelto(reaccionar($, fin, 'tranquilo', FINAL_MS))
    }
    return next(e)
  })
}
