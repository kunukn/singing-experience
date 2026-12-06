import type { Ref } from 'vue'

import { START_LOCATION } from 'vue-router'

/*
 * Call once at the app root with the <main> element. A client-side
 * navigation swaps the page without a page load, so a screen reader announces
 * nothing, and focus stays behind: on <body> when the clicked link was
 * removed with the old page, or on the top bar's Back button. After each
 * change of page, focus moves to the new page's <h1>, so a screen reader
 * reads the page name and Tab continues from the top of the page, as after a
 * full load. A page without an <h1> (the 404 page) focuses <main> instead.
 *
 * Skipped on the first load, where the browser already starts at the top,
 * and when only the query changes (switching tabs within a program).
 * The `data-route-focus` rule in style.css hides the focus ring: the target
 * isn't a control, and the page should look the same as before.
 */
export function useRouteFocus(main: Readonly<Ref<HTMLElement | null>>) {
  const router = useRouter()

  const removeHook = router.afterEach(async (to, from, failure) => {
    if (failure || from === START_LOCATION || to.path === from.path) return

    /* afterEach runs before the new page renders */
    await nextTick()
    const target = main.value?.querySelector('h1') ?? main.value
    if (!target) return

    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
    target.setAttribute('data-route-focus', '')
    /* The router's own scroll handling decides the scroll position */
    target.focus({ preventScroll: true })
  })

  onScopeDispose(removeHook)
}
