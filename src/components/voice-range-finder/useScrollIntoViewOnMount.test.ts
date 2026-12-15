// @vitest-environment happy-dom
import { afterEach, describe, expect, test, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { useScrollIntoViewOnMount } from './useScrollIntoViewOnMount'

const Card = defineComponent({
  setup() {
    useScrollIntoViewOnMount(useTemplateRef<HTMLElement>('root'))

    return () => h('section', { ref: 'root' })
  },
})

function stubReducedMotion(matches: boolean) {
  vi.spyOn(window, 'matchMedia').mockReturnValue({
    matches,
  } as MediaQueryList)
}

describe('useScrollIntoViewOnMount', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test.each([
    { reduced: false, behavior: 'smooth' },
    { reduced: true, behavior: 'auto' },
  ])(
    'should scroll to the nearest edge, $behavior when reduced motion is $reduced',
    ({ reduced, behavior }) => {
      stubReducedMotion(reduced)
      const scrollIntoView = vi.fn()
      vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(
        scrollIntoView,
      )

      mount(Card)

      expect(scrollIntoView).toHaveBeenCalledWith({
        block: 'nearest',
        behavior,
      })
    },
  )
})
