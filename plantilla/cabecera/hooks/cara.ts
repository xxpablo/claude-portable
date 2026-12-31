// Dibujo de la mascota: una rejilla de 18 × 6 medias celdas que se convierte en 3 filas de texto.

export type Animo =
  | 'tranquilo' | 'sorprendido' | 'pensando' | 'leyendo' | 'escribiendo' | 'ejecutando'
  | 'navegando' | 'delegando' | 'esperando' | 'feliz' | 'carino' | 'animado' | 'preocupado' | 'error' | 'dormido'

export type Pose = {
  ojos: 'centro' | 'izquierda' | 'derecha' | 'abajo' | 'cerrados' | 'abiertos' | 'felices'
  brazos: 'medio' | 'arriba' | 'abajo' | 'izquierda' | 'derecha'
  patas: 'quietas' | 'a' | 'b'
  /** Un paso hacia abajo: alternarlo hace que salte. */
  baja: boolean
}

type Estilo = { color: string; texto: string; ms: number; poses: Partial<Pose>[] }

export const REPOSO: Pose = { ojos: 'centro', brazos: 'medio', patas: 'quietas', baja: false }

export const ESTILOS: Record<Animo, Estilo> = {
  tranquilo: { color: '#D77757', texto: '', ms: 0, poses: [{}] },
  sorprendido: { color: '#FFC857', texto: '¡a ello!', ms: 160, poses: [{ ojos: 'abiertos', brazos: 'arriba' }, { ojos: 'abiertos', brazos: 'arriba', baja: true }] },
  pensando: { color: '#A78BFA', texto: 'pensando', ms: 450, poses: [{ ojos: 'izquierda' }, { ojos: 'izquierda' }, { ojos: 'centro' }, { ojos: 'derecha' }, { ojos: 'derecha' }, { ojos: 'cerrados' }] },
  leyendo: { color: '#5AA9E6', texto: 'leyendo', ms: 260, poses: [{ ojos: 'izquierda' }, { ojos: 'centro' }, { ojos: 'derecha' }, { ojos: 'centro' }] },
  escribiendo: { color: '#4FC38A', texto: 'escribiendo', ms: 200, poses: [{ ojos: 'abajo', brazos: 'izquierda' }, { ojos: 'abajo', brazos: 'derecha' }] },
  ejecutando: { color: '#F2A541', texto: 'ejecutando', ms: 220, poses: [{ patas: 'a', brazos: 'izquierda' }, { patas: 'b', brazos: 'derecha' }] },
  navegando: { color: '#3CC8C8', texto: 'navegando', ms: 300, poses: [{ ojos: 'derecha', patas: 'a' }, { ojos: 'derecha', patas: 'b' }] },
  delegando: { color: '#E07BE0', texto: 'delegando', ms: 350, poses: [{ brazos: 'arriba' }, { brazos: 'medio' }] },
  esperando: { color: '#FFD84D', texto: 'te necesito', ms: 450, poses: [{ ojos: 'abiertos', brazos: 'derecha' }, { ojos: 'abiertos', brazos: 'medio' }] },
  feliz: { color: '#6FDC8C', texto: '¡listo!', ms: 220, poses: [{ ojos: 'felices', brazos: 'arriba' }, { ojos: 'felices', brazos: 'arriba', baja: true }] },
  carino: { color: '#FF8FB1', texto: '♥ gracias', ms: 260, poses: [{ ojos: 'felices', brazos: 'izquierda' }, { ojos: 'felices', brazos: 'derecha' }] },
  animado: { color: '#FFB03A', texto: '¡vamos!', ms: 180, poses: [{ ojos: 'felices', patas: 'a', brazos: 'arriba' }, { ojos: 'felices', patas: 'b', brazos: 'arriba', baja: true }] },
  preocupado: { color: '#8FA3C7', texto: 'lo reviso', ms: 400, poses: [{ ojos: 'abajo', brazos: 'abajo' }, { ojos: 'cerrados', brazos: 'abajo' }] },
  error: { color: '#EF5A5A', texto: '¡uy!', ms: 140, poses: [{ ojos: 'abiertos', brazos: 'izquierda' }, { ojos: 'abiertos', brazos: 'derecha' }] },
  dormido: { color: '#8A6F66', texto: 'z', ms: 1200, poses: [{ ojos: 'cerrados', brazos: 'abajo' }, { ojos: 'cerrados', brazos: 'abajo', baja: true }] },
}

// Arriba-izquierda 1, arriba-derecha 2, abajo-izquierda 4, abajo-derecha 8.
const CUADRANTES = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█'
const HUECOS: Record<Pose['ojos'], [number, number][]> = {
  centro: [[1, 0]],
  izquierda: [[1, -1]],
  derecha: [[1, 1]],
  abajo: [[2, 0]],
  cerrados: [],
  abiertos: [[1, 0], [2, 0]],
  felices: [[1, 0], [2, -1], [2, 1]],
}
const ALTURA: Record<Pose['brazos'], [number, number]> = {
  medio: [2, 2],
  arriba: [1, 1],
  abajo: [3, 3],
  izquierda: [1, 3],
  derecha: [3, 1],
}

export function dibujar(pose: Pose): string[] {
  const celdas = Array.from({ length: 6 }, () => Array<boolean>(18).fill(false))
  const poner = (f: number, c: number, v = true) => {
    const fila = celdas[f + (pose.baja ? 1 : 0)]
    if (fila) fila[c] = v
  }
  for (let f = 0; f < 4; f++) for (let c = 3; c <= 15; c++) poner(f, c)
  const [izq, der] = ALTURA[pose.brazos]
  for (const c of [1, 2]) poner(izq, c)
  for (const c of [16, 17]) poner(der, c)
  for (const ojo of [5, 13]) for (const [f, c] of HUECOS[pose.ojos]) poner(f, ojo + c, false)
  const patas = pose.patas === 'a' ? [3, 13] : pose.patas === 'b' ? [5, 15] : [3, 5, 13, 15]
  for (const c of patas) poner(4, c)

  return [0, 2, 4].map(f => {
    let fila = ''
    for (let c = 0; c < 18; c += 2) {
      const bit = (df: number, dc: number, v: number) => (celdas[f + df]?.[c + dc] ? v : 0)
      fila += CUADRANTES[bit(0, 0, 1) + bit(0, 1, 2) + bit(1, 0, 4) + bit(1, 1, 8)]
    }
    return fila
  })
}

/** Acerca un color a otro, para que el cambio de ánimo sea gradual. */
export function mezclar(de: string, a: string, parte: number): string {
  const canal = (s: string, i: number) => parseInt(s.slice(1 + 2 * i, 3 + 2 * i), 16)
  const lejos = [0, 1, 2].some(i => Math.abs(canal(a, i) - canal(de, i)) > 12)
  if (!lejos) return a
  return `#${[0, 1, 2].map(i => Math.round(canal(de, i) + (canal(a, i) - canal(de, i)) * parte).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}

/** Reacción al texto que escribe la persona; sin coincidencia, sorpresa. */
export function reaccion(texto: string): Animo {
  const t = texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (/\bno (funciona|sirve|anda|se ve|aparece)|\b(error|falla|fallo|mal|roto|problema|bug)\b/.test(t)) return 'preocupado'
  if (/\b(gracias|perfecto|impecable|genial|excelente|bravo|bien hecho|me encanta|buenisimo|increible|thanks|great)\b/.test(t)) return 'carino'
  if (/\b(vamos|dale|adelante|ahora|empecemos|go)\b/.test(t)) return 'animado'
  return 'sorprendido'
}

export function animoDe(herramienta: string): Animo {
  if (/^(Read|Grep|Glob|ToolSearch|Skill)$|memory_(read|list)/.test(herramienta)) return 'leyendo'
  if (/^(Edit|Write|NotebookEdit)$/.test(herramienta)) return 'escribiendo'
  if (/^Web|chrome|browser/i.test(herramienta)) return 'navegando'
  if (/^(Agent|Task)$/.test(herramienta)) return 'delegando'
  if (herramienta === 'AskUserQuestion') return 'esperando'
  return 'ejecutando'
}
