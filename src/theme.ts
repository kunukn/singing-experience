import { definePreset, palette } from '@primeuix/themes'
import Aura from '@primeuix/themes/aura'

/* Aura colours the text of tabs and of outlined, text and link buttons with
 * the 500 shades on light surfaces, too faint to read there. These are the
 * app's readable ones, from style.css (design-rules.md "Coloured Text"). */
const GREEN_TEXT = 'var(--app-green-text)'
const RED_TEXT = 'var(--app-red-text)'
const ORANGE_TEXT = 'var(--app-orange-text)'
const PURPLE_TEXT = 'var(--app-purple-text)'

const READABLE_BUTTON_TEXT = {
  primary: { color: GREEN_TEXT },
  success: { color: GREEN_TEXT },
  danger: { color: RED_TEXT },
  warn: { color: ORANGE_TEXT },
  help: { color: PURPLE_TEXT },
}

/* Filled buttons on light surfaces, where Aura's white label is too faint on
 * the 500s. Green and orange are bright, so they keep their fill and take a
 * dark label, as in dark mode. Red and purple are darker: they keep the white
 * label, one step further down. No state may go where its label stops being readable,
 * which is why green stops at 600 and orange gets lighter instead. */
const GREEN_LABEL = {
  color: '{green.950}',
  hoverColor: '{green.950}',
  activeColor: '{green.950}',
  activeBackground: '{green.600}',
  activeBorderColor: '{green.600}',
}

const READABLE_FILLED_BUTTONS = {
  primary: GREEN_LABEL,
  success: GREEN_LABEL,
  warn: {
    color: '{orange.950}',
    hoverColor: '{orange.950}',
    activeColor: '{orange.950}',
    hoverBackground: '{orange.400}',
    hoverBorderColor: '{orange.400}',
    activeBackground: '{orange.300}',
    activeBorderColor: '{orange.300}',
  },
  danger: {
    background: '{red.600}',
    borderColor: '{red.600}',
    hoverBackground: '{red.700}',
    hoverBorderColor: '{red.700}',
    activeBackground: '{red.800}',
    activeBorderColor: '{red.800}',
  },
  help: {
    background: '{purple.600}',
    borderColor: '{purple.600}',
    hoverBackground: '{purple.700}',
    hoverBorderColor: '{purple.700}',
    activeBackground: '{purple.800}',
    activeBorderColor: '{purple.800}',
  },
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
          root: READABLE_FILLED_BUTTONS,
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
