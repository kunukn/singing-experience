// @vitest-environment happy-dom
import { afterEach, describe, expect, test } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import PrimeVue from 'primevue/config'

import SteppedSlider from './SteppedSlider.vue'

const TRACK_LEFT = 100
const TRACK_WIDTH = 900

let wrapper: VueWrapper

/* 10 to 100 in tens: a tick every 100 px along a 900 px track */
function mountSlider(modelValue: number) {
  wrapper = mount(SteppedSlider, {
    props: {
      modelValue,
      min: 10,
      max: 100,
      step: 10,
      'onUpdate:modelValue': (value: number) =>
        wrapper.setProps({ modelValue: value }),
    },
    attachTo: document.body,
    global: { plugins: [PrimeVue] },
  })

  const root = wrapper.get('[data-pc-name="slider"]').element
  root.getBoundingClientRect = () => new DOMRect(TRACK_LEFT, 0, TRACK_WIDTH, 4)
}

const clickAt = (clientX: number) =>
  wrapper.get('[data-pc-name="slider"]').trigger('click', { clientX })

const lastValue = () => wrapper.emitted('update:modelValue')?.at(-1)?.[0]

afterEach(() => wrapper.unmount())

describe('SteppedSlider', () => {
  /* PrimeVue alone leaves 30 be for a click just past the 20 tick */
  test.each([
    { clientX: TRACK_LEFT + 100 + 10, expected: 20 },
    { clientX: TRACK_LEFT + 100 - 10, expected: 20 },
    { clientX: TRACK_LEFT + 140, expected: 20 },
    { clientX: TRACK_LEFT + 260, expected: 40 },
    { clientX: TRACK_LEFT + 690, expected: 80 },
  ])(
    'should take the nearest step for a click at $clientX',
    async ({ clientX, expected }) => {
      mountSlider(30)

      await clickAt(clientX)

      expect(lastValue()).toBe(expected)
    },
  )

  test('should keep to the ends for a click past them', async () => {
    mountSlider(50)

    await clickAt(TRACK_LEFT - 20)
    expect(lastValue()).toBe(10)

    await clickAt(TRACK_LEFT + TRACK_WIDTH + 20)
    expect(lastValue()).toBe(100)
  })

  test('should leave the value be for a click on the handle', async () => {
    mountSlider(30)

    await wrapper
      .get('[data-pc-section="handle"]')
      .trigger('click', { clientX: TRACK_LEFT + 600 })

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  test('should focus the handle, so the keys carry on from the click', async () => {
    mountSlider(30)

    await clickAt(TRACK_LEFT + 400)

    expect(document.activeElement).toBe(
      wrapper.get('[data-pc-section="handle"]').element,
    )
  })

  describe('drag', () => {
    const handle = () => wrapper.get('[data-pc-section="handle"]')
    const pointer = (type: string, clientX: number) =>
      handle().trigger(type, { pointerId: 1, button: 0, clientX })

    /* PrimeVue alone keeps 30 until the pointer reaches the next tick */
    test.each([
      { clientX: TRACK_LEFT + 260, expected: 40 },
      { clientX: TRACK_LEFT + 140, expected: 20 },
      { clientX: TRACK_LEFT + 1200, expected: 100 },
    ])(
      'should take the nearest step for a drag to $clientX',
      async ({ clientX, expected }) => {
        mountSlider(30)

        await pointer('pointerdown', TRACK_LEFT + 200)
        await pointer('pointermove', clientX)

        expect(lastValue()).toBe(expected)
      },
    )

    test('should stop following the pointer once it is let go', async () => {
      mountSlider(30)

      await pointer('pointerdown', TRACK_LEFT + 200)
      await pointer('pointermove', TRACK_LEFT + 460)
      await pointer('pointerup', TRACK_LEFT + 460)
      await pointer('pointermove', TRACK_LEFT + 800)

      expect(wrapper.emitted('update:modelValue')).toEqual([[60]])
    })

    test('should not follow a pointer pressed on the track', async () => {
      mountSlider(30)

      await wrapper
        .get('[data-pc-name="slider"]')
        .trigger('pointerdown', { pointerId: 1, button: 0, clientX: 600 })
      await pointer('pointermove', TRACK_LEFT + 800)

      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    })

    test("should keep PrimeVue's own touch drag from starting", async () => {
      mountSlider(30)

      await handle().trigger('touchstart', {
        touches: [{ pageX: TRACK_LEFT + 800, pageY: 0 }],
      })

      expect(
        wrapper.get('[data-pc-name="slider"]').attributes('data-p-sliding'),
      ).toBe('false')
    })
  })
})
