import { expect, test } from 'claude-code/testing'

import { animoDe, dibujar, ESTILOS, mezclar, reaccion, REPOSO } from './cara'

test('en reposo es idéntica al logo original', async () => {
  expect(dibujar(REPOSO)).toEqual([' ▐▛███▛█ ', '▝▜██████▀', ' ▝▝   ▝▝ '])
})

test('todos los fotogramas miden igual, para que el texto no salte', async () => {
  for (const e of Object.values(ESTILOS)) {
    for (const p of e.poses) {
      const filas = dibujar({ ...REPOSO, ...p })
      expect(filas.map(f => f.length)).toEqual([9, 9, 9])
    }
  }
})

test('reacciona al texto y a las herramientas', async () => {
  expect(reaccion('Se ve impecable')).toBe('carino')
  expect(reaccion('el botón NO funciona')).toBe('preocupado')
  expect(reaccion('ahora vamos con esto')).toBe('animado')
  expect(reaccion('crea un archivo')).toBe('sorprendido')
  expect(animoDe('Grep')).toBe('leyendo')
  expect(animoDe('PowerShell')).toBe('ejecutando')
})

test('el color llega a su destino', async () => {
  let c = '#D77757'
  for (let i = 0; i < 12; i++) c = mezclar(c, '#A78BFA', 0.45)
  expect(c).toBe('#A78BFA')
})
