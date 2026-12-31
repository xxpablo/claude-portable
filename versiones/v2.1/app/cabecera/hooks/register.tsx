import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Datos } from '../types'

// Mismo dibujo que la bienvenida de Claude Code, en medias celdas.
const ICONO = [' ▐▛███▛█ ', '▝▜██████▀', ' ▝▝   ▝▝ ']
const NIVELES = ['low', 'medium', 'high', 'xhigh', 'max']

const datos = atom({ plugin: 'cabecera', key: 'datos' } as const, { version: '', modelo: '', plan: '', carpeta: '' })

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

async function carpeta($: EngineInterface): Promise<string> {
  const ruta = await $.session.root()
  const casa = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
  return casa && ruta.toLowerCase().startsWith(casa.toLowerCase()) ? `~${ruta.slice(casa.length)}` : ruta
}

export const register: Register = on => {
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
    return r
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

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const d = await read($, datos)
    if (e.surface !== 'terminal' || e.props.hasSurvey || !d.version) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const detalle = [d.modelo, d.plan].filter(Boolean).join(' · ')
    const titulo = (
      <Text wrap="truncate-end">
        <Text bold>Claude Code</Text> <Text color="inactive">v{d.version}</Text>
      </Text>
    )
    // En una ventana muy baja, una sola línea.
    if (e.props.maxRows < ICONO.length) {
      return (
        <Text wrap="truncate-end">
          <Text color="claude">✻ </Text>
          <Text bold>Claude Code</Text> <Text color="inactive">v{d.version} · {detalle}</Text>
        </Text>
      )
    }
    return (
      <Box flexDirection="row" gap={2} paddingTop={e.props.maxRows > 8 ? 1 : 0}>
        <Box flexDirection="column" flexShrink={0}>
          {ICONO.map(fila => (
            <Text color="claude">{fila}</Text>
          ))}
        </Box>
        <Box flexDirection="column" flexShrink={1}>
          {titulo}
          <Text color="inactive" wrap="truncate-end">{detalle}</Text>
          <Text color="inactive" wrap="truncate-middle">{d.carpeta}</Text>
        </Box>
      </Box>
    )
  })
}
