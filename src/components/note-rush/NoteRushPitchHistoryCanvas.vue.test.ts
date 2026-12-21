// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { nextTick } from 'vue'
import { midiToFrequency } from '@/utils/noteUtils'
import NoteRushPitchHistoryCanvas from './NoteRushPitchHistoryCanvas.vue'

const G3_MIDI = 55

let unmountCanvas: (() => void) | null = null

afterEach(() => {
  unmountCanvas?.()
  unmountCanvas = null
  useSettings().isGameCentsEnabled.value = false
  vi.restoreAllMocks()
})

/* A 2D context that ignores all drawing but remembers the text written */
function mockCanvasContext() {
  const texts: string[] = []
  const gradient = { addColorStop: () => {} }
  const context = new Proxy({} as Record<string, unknown>, {
    get(target, key: string) {
      if (key in target) return target[key]
      if (key === 'fillText') return (text: string) => texts.push(text)
      if (key === 'measureText') return () => ({ width: 10 })
      if (key.startsWith('create')) return () => gradient

      return () => {}
    },
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as unknown as CanvasRenderingContext2D & GPUCanvasContext,
  )
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 600, 400),
  )

  return texts
}

/* The singer holds a G3 that is 39 cents sharp */
async function drawnTexts({ isInGame = false, midiMax = 72 } = {}) {
  const texts = mockCanvasContext()
  const wrapper = mount(NoteRushPitchHistoryCanvas, {
    props: {
      noteInfo: null,
      isListening: false,
      isClean: true,
      midiMin: 48,
      midiMax,
      gridMidis: [],
      previewMidi: G3_MIDI,
      previewNoteLabel: 'G3',
      previewFrequency: midiToFrequency(G3_MIDI + 0.39),
      hitToleranceCents: 50,
      simplifyChart: isInGame,
    },
  })
  unmountCanvas = () => wrapper.unmount()
  await nextTick()
  await nextTick()

  return texts
}

describe('NoteRushPitchHistoryCanvas - cents on the preview label', () => {
  test('should show the note name alone by default', async () => {
    const texts = await drawnTexts()

    expect(texts).toContain('G3')
    expect(texts).not.toContain('G3 +39¢')
  })

  test('should show cents on the idle preview when turned on', async () => {
    useSettings().isGameCentsEnabled.value = true

    expect(await drawnTexts()).toContain('G3 +39¢')
  })

  test('should keep the cents when singing above the chart', async () => {
    useSettings().isGameCentsEnabled.value = true

    expect(await drawnTexts({ midiMax: G3_MIDI - 3 })).toContain('G3 +39¢')
  })

  test('should show the note name alone in a game', async () => {
    useSettings().isGameCentsEnabled.value = true
    const texts = await drawnTexts({ isInGame: true })

    expect(texts).toContain('G3')
    expect(texts).not.toContain('G3 +39¢')
  })
})
