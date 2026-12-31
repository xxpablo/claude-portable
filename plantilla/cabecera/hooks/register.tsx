import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Cara, Datos, Medidas } from '../types'
import { animar, saludar } from './animo'
import { dibujar, REPOSO } from './cara'
import { anotar, medir } from './medidas'

// Mismo dibujo que la bienvenida de Claude Code.
const ICONO = dibujar(REPOSO)
const MEDIR_MS = 5000
const NIVELES = ['low', 'medium', 'high', 'xhigh', 'max']

const datos = atom({ plugin: 'cabecera', key: 'datos' } as const, { version: '', modelo: '', plan: '', carpeta: '' })
const medidas = atom({ plugin: 'cabecera', key: 'medidas' } as const, {} as Medidas)
const cara = atom({ plugin: 'cabecera', key: 'cara' } as const, null as Cara | null)

// claude-opus-5-6 → Opus 5.6
function nombre(modelo: string): string {
  const m = /claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(modelo)
  if (!m?.[1]) return modelo
  return `${m[1][0]?.toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ''}`
}

const conEsfuerzo = (modelo: string, esfuerzo?: string | number) =>
  esfuerzo === undefined ? modelo : `${modelo} with ${esfuerzo} effort`

// Solo escribe lo que cambia, para no redibujar sin motivo.
async function guardar($: EngineInterface, nuevo: Partial<Datos>): Promise<void> {
  const antes = await read($, datos)
  const claves = Object.keys(nuevo) as (keyof Datos)[]
  if (claves.some(k => nuevo[k] && nuevo[k] !== antes[k])) {
    await update($, datos, d => ({ ...d, ...Object.fromEntries(claves.filter(k => nuevo[k]).map(k => [k, nuevo[k]])) }))
  }
}

// Porcentaje de la ventana de contexto que queda libre; se conoce desde la primera respuesta.
const tokensLibres = (c: { percent?: number }) => (c.percent === undefined ? undefined : 100 - c.percent)

async function carpeta($: EngineInterface): Promise<string> {
  const ruta = await $.session.root()
  const casa = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
  return casa && ruta.toLowerCase().startsWith(casa.toLowerCase()) ? `~${ruta.slice(casa.length)}` : ruta
}

export const register: Register = on => {
  animar(on)

  on('session.start', async ($, e, next) => {
    const r = await next(e)
    // Al continuar una conversación no hay bienvenida de la que tomar los datos.
    const plan = await $.store.get('plan')
    const antes = await read($, datos)
    await guardar($, {
      version: (await $.session.version()).version,
      modelo: antes.modelo || nombre(await $.session.model()),
      plan: antes.plan || (typeof plan === 'string' ? plan : ''),
      carpeta: await carpeta($),
    })
    await anotar($, { tokens: tokensLibres((await $.session.usage()).context) })
    await saludar($)
    void medir($)
    $.clock.every(MEDIR_MS, () => medir($))
    return r
  })

  on('session.measure', async ($, e, next) => {
    await anotar($, { tokens: tokensLibres(e.context) })
    return next(e)
  })

  // La bienvenida ya trae los textos exactos. Se toman de ahí y se oculta, para no verla dos veces.
  on('ui.render', { component: 'Welcome' }, ($, e, next) => {
    if (!e.props.isLive) return next(e)
    const { version, model, plan, cwd } = e.props
    // Mientras se dibuja no se puede escribir el estado: se hace justo después.
    void $.clock.after(1, async () => {
      await guardar($, { version, modelo: model, plan, carpeta: cwd })
      if (plan) await $.store.set('plan', plan)
    })
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  // Cada petición dice el modelo y el esfuerzo que se usan de verdad.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId === undefined) await guardar($, { modelo: conEsfuerzo(nombre(e.model), e.effort) })
    return yield* next(e)
  })

  // Tras /model, /effort o /cd se actualiza sin esperar al siguiente mensaje.
  on('command.run', async ($, e, next) => {
    const r = await next(e)
    const antes = (await read($, datos)).modelo
    const esfuerzo = / with (\S+) effort/.exec(antes)?.[1]
    if (e.command === 'model') await guardar($, { modelo: conEsfuerzo(nombre(await $.session.model()), esfuerzo) })
    if (e.command === 'effort' && NIVELES.includes(e.args.trim())) {
      await guardar($, { modelo: conEsfuerzo(antes.replace(/ with .*/, ''), e.args.trim()) })
    }
    if (e.command === 'cd') await guardar($, { carpeta: await carpeta($) })
    return r
  })

  // Bajo el cuadro de texto. Claude Code da ahí cinco filas como mucho.
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const d = await read($, datos)
    const m = await read($, medidas)
    const c = await read($, cara)
    const tono = c?.color ?? 'claude'
    if (!d.version) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const detalle = [d.modelo, d.plan].filter(Boolean).join(' · ')
    const titulo = (
      <Text wrap="truncate-end">
        <Text bold>Claude Code</Text> <Text color="inactive">v{d.version}</Text>
        {c?.texto ? <Text color={tono}> · {c.texto}</Text> : null}
      </Text>
    )
    // En una ventana muy baja, una sola línea.
    if (e.props.maxRows < ICONO.length) {
      return (
        <Text wrap="truncate-end">
          <Text color={tono}>✻ </Text>
          <Text bold>Claude Code</Text> <Text color="inactive">v{d.version} · {detalle}</Text>
        </Text>
      )
    }
    // Amarillo o rojo al acercarse al límite.
    const dato = (v: number | undefined, unidad: string, aviso: number, alarma: number) => {
      if (v === undefined) return <Text color="inactive">{'n/d'.padStart(4)}</Text>
      const color = v >= alarma ? 'error' : v >= aviso ? 'warning' : 'text'
      return <Text color={color}>{`${v}${unidad}`.padStart(4)}</Text>
    }
    const libres = m.tokens
    const panel = (
      <Box flexDirection="column" flexShrink={0}>
        <Text>
          <Text color="inactive">Temp  CPU </Text>{dato(m.tempCpu, '°', 80, 90)}
          <Text color="inactive"> · GPU </Text>{dato(m.tempGpu, '°', 80, 90)}
        </Text>
        <Text>
          <Text color="inactive">Uso   CPU </Text>{dato(m.cpu, '%', 80, 95)}
          <Text color="inactive"> · RAM </Text>{dato(m.ram, '%', 85, 95)}
        </Text>
        <Text>
          <Text color="inactive">Tokens libres </Text>
          {libres === undefined ? (
            <Text color="inactive">—</Text>
          ) : (
            <Text color={libres <= 10 ? 'error' : libres <= 25 ? 'warning' : 'text'}>{`${libres}%`}</Text>
          )}
        </Text>
      </Box>
    )
    const banner = (
      <Box flexDirection="row" gap={2} width={e.props.columns}>
        <Box flexDirection="column" flexShrink={0}>
          {(c?.filas ?? ICONO).map(fila => (
            <Text color={tono}>{fila}</Text>
          ))}
        </Box>
        <Box flexDirection="column" flexGrow={1} flexShrink={1}>
          {titulo}
          <Text color="inactive" wrap="truncate-end">{detalle}</Text>
          <Text color="inactive" wrap="truncate-middle">{d.carpeta}</Text>
        </Box>
        {e.props.columns >= 64 ? panel : null}
      </Box>
    )
    if (!e.props.text) return banner
    // Si la persona tiene su propia barra de estado, se conserva debajo.
    return (
      <Box flexDirection="column">
        {banner}
        {await next(e)}
      </Box>
    )
  })
}
