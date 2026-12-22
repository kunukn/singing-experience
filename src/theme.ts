import { definePreset, palette } from '@primeuix/themes'
import Aura from '@primeuix/themes/aura'

/* Aura colours the text of tabs and of outlined, text and link buttons with
 * the 500 shades on light surfaces, too faint to read there. These are the
 * app's readable ones, from style.css (design-rules.md "Coloured Text"). */
const GREEN_TEXT = 'var(--app-green-text)'
const RED_TEXT = 'var(--app-red-text)'
const ORANGE_TEXT = 'var(--app-orange-text)'

const READABLE_BUTTON_TEXT = {
  primary: { color: GREEN_TEXT },
  success: { color: GREEN_TEXT },
  danger: { color: RED_TEXT },
  warn: { color: ORANGE_TEXT },
}

const Theme = definePreset(Aura, {
  semantic: {
    /* Aura's own primary is emerald, a near miss of the green its `success`
     * buttons use. One green for both. */
    primary: palette('{green}'),
    formField: {
      /* Small controls are the app's default size (see AGENTS.md); Aura's
       * 0.75rem (12px) is too small for children. Semantic rather than
       * per-component, so buttons, selects and select buttons in one row
       * share a text size. */
      sm: { fontSize: '0.875rem' },
    },
  },
  components: {
    tabs: {
      /* The underline follows the label: the active label is about as dark as
       * the grey ones, so without seeing its hue the line is what marks it. */
      tab: { activeColor: GREEN_TEXT, activeBorderColor: GREEN_TEXT },
      activeBar: { background: GREEN_TEXT },
    },
    button: {
      colorScheme: {
        light: {
          outlined: READABLE_BUTTON_TEXT,
          text: READABLE_BUTTON_TEXT,
          link: {
            color: GREEN_TEXT,
            hoverColor: GREEN_TEXT,
            activeColor: GREEN_TEXT,
          },
        },
      },
    },
  },
})

export default Theme
