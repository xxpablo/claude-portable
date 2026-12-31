import { expect, mock, test } from 'claude-code/testing'

const FRANJA = {
  plugin: 'cabecera',
  surface: 'terminal',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 12, bodyColumns: 95, scroll: { offset: 0, bodyRows: 12 }, view: {} },
} as const

test('al continuar una conversación muestra los datos sin bienvenida', async ($, on) => {
  mock.store(on, { plan: 'Claude Pro' })
  mock.env(on, { USERPROFILE: 'C:\\Users\\ana' })
  on('session.version', () => ({ value: { version: '2.1.358' } }))
  on('session.model', () => ({ value: 'claude-opus-5-6' }))
  on('session.root', () => ({ value: 'C:\\Users\\ana\\Desktop' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: 'C:\\Users\\ana\\Desktop', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(FRANJA)
  expect((await ui.find({ type: 'Text', text: /Opus 5\.6 · Claude Pro/ }))?.text).toBe('Opus 5.6 · Claude Pro')
  expect((await ui.find({ type: 'Text', text: /~/ }))?.text).toBe('~\\Desktop')
  await ui.unmount()
})
