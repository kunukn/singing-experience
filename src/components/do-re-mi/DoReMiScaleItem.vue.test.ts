// @vitest-environment happy-dom
import { beforeEach, describe, expect, test } from 'vitest'
import { mount } from '@vue/test-utils'
import DoReMiScaleItem from './DoReMiScaleItem.vue'

const defaultStep = { solfege: 'Do', note: 'C' as const, octave: 4 }

function mountItem(propsOverrides = {}) {
  return mount(DoReMiScaleItem, {
    props: {
      step: defaultStep,
      status: 'upcoming' as const,
      isComplete: false,
      isStarted: false,
      isHighlighted: false,
      holdProgress: 0,
      buttonTitle: 'Play Do',
      ...propsOverrides,
    },
  })
}

/* The preview colours read the theme from localStorage. */
beforeEach(() => {
  localStorage.clear()
})

describe('DoReMiScaleItem', () => {
  test('should render solfège label and note name', () => {
    const wrapper = mountItem({ isHighlighted: true })
    expect(wrapper.get('button').text()).toBe('Do')
    expect(wrapper.text()).toContain('C4')
    expect(wrapper.attributes('data-highlighted')).toBe('true')
  })

  test('should emit click when solfège button is clicked', async () => {
    const wrapper = mountItem()
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('click')).toHaveLength(1)

    const excluded = mountItem({ excluded: true })
    await excluded.get('button').trigger('click')
    expect(excluded.emitted('click')).toHaveLength(1)
  })

  test('should show a status icon for every step state', () => {
    const iconOf = (props: object) =>
      mountItem(props).get('[data-testid="status-icon"]').text()

    expect(iconOf({ status: 'completed' })).toBe('✓')
    expect(iconOf({ status: 'current', isComplete: true })).toBe('✓')
    expect(iconOf({ status: 'current', isStarted: true })).toBe('●')
    expect(iconOf({ status: 'upcoming' })).toBe('○')
  })

  test('should set progress bar width based on holdProgress for current step', () => {
    const wrapper = mountItem({ status: 'current', holdProgress: 0.5 })
    expect(
      wrapper.get('[data-testid="progress-bar"]').attributes('style'),
    ).toContain('width: 50%')
  })

  test('should set progress bar to 100% for completed step', () => {
    const wrapper = mountItem({ status: 'completed' })
    expect(wrapper.attributes('data-status')).toBe('completed')
    expect(
      wrapper.get('[data-testid="progress-bar"]').attributes('style'),
    ).toContain('width: 100%')
  })

  test('should blank out an excluded step even when completed', () => {
    const wrapper = mountItem({ excluded: true, status: 'completed' })
    expect(wrapper.get('button').text()).toBe('–')
    expect(wrapper.attributes('data-included')).toBe('false')
    expect(wrapper.get('[data-testid="status-icon"]').text()).toBe('○')
    expect(
      wrapper.get('[data-testid="progress-bar"]').attributes('style'),
    ).toContain('width: 0%')
  })

  test('should cents-colour the preview line only when given cents', () => {
    const isCentsColoured = (previewCents: number | null) =>
      mountItem({ previewOffsetPercent: 50, previewCents })
        .get('[data-testid="preview-line"]')
        .attributes('data-cents-coloured')

    expect(isCentsColoured(12)).toBe('true')
    expect(isCentsColoured(null)).toBe('false')
  })

  test('should not cents-colour an out-of-range preview despite cents', () => {
    const wrapper = mountItem({
      previewOffsetPercent: 50,
      previewCents: 12,
      previewIsOutOfRange: true,
    })

    expect(
      wrapper
        .get('[data-testid="preview-line"]')
        .attributes('data-cents-coloured'),
    ).toBe('false')
    expect(
      wrapper
        .get('[data-testid="preview-indicator"]')
        .attributes('data-out-of-range'),
    ).toBe('true')
  })
})
