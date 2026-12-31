import { expect, mock, test } from 'claude-code/testing'

import { elegir } from './medidas'

const FRANJA = {
  plugin: 'cabecera',
  surface: 'terminal',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 12, bodyColumns: 95, scroll: { offset: 0, bodyRows: 12 }, view: {} },
} as const

test('al continuar una conversación muestra los datos sin bienvenida', async ($, on) => {
  mock.store(on, { plan: 'Claude Pro' })
  mock.clock(on)
  mock.env(on, { USERPROFILE: 'C:\\Users\\ana' })
  on('session.version', () => ({ value: { version: '2.1.358' } }))
  on('session.model', () => ({ value: 'claude-opus-5-6' }))
  on('session.root', () => ({ value: 'C:\\Users\\ana\\Desktop' }))
  on('session.usage', () => ({ value: { context: { window: 200000, tokens: 30000, percent: 15 }, rateLimits: [], startedAt: 0 } }))
  on('http.fetch', () => {
    throw new Error('sin LibreHardwareMonitor')
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: 'C:\\Users\\ana\\Desktop', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(FRANJA)
  expect((await ui.find({ type: 'Text', text: /Opus 5\.6 · Claude Pro/ }))?.text).toBe('Opus 5.6 · Claude Pro')
  expect((await ui.find({ type: 'Text', text: /~/ }))?.text).toBe('~\\Desktop')
  expect((await ui.find({ type: 'Text', text: /^Tokens libres/ }))?.text).toBe('Tokens libres 85%')
  await ui.unmount()
})

test('elige los sensores correctos', async () => {
  const s = (SensorId: string, Type: string, Text: string) => ({ SensorId, Type, Text })
  const arbol = {
    Children: [
      s('/intelcpu/0/temperature/0', 'Temperature', 'Core Max'),
      s('/intelcpu/0/temperature/18', 'Temperature', 'CPU Package'),
      s('/intelcpu/0/load/1', 'Load', 'CPU Core Max'),
      s('/intelcpu/0/load/0', 'Load', 'CPU Total'),
      s('/vram/load/1', 'Load', 'Memory'),
      s('/ram/load/0', 'Load', 'Memory'),
      s('/gpu-nvidia/0/temperature/0', 'Temperature', 'GPU Core'),
    ],
  }
  expect(elegir(arbol)).toEqual({
    tempCpu: '/intelcpu/0/temperature/18',
    tempGpu: '/gpu-nvidia/0/temperature/0',
    cpu: '/intelcpu/0/load/0',
    ram: '/ram/load/0',
  })
})
