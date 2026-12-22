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
 * the 500s. Green, red and purple keep the white label on the first shade dark
 * enough for it. Orange keeps its fill and takes a dark label, as in dark mode;
 * it gets lighter on hover, because that label is too faint on orange-600. */
const GREEN_FILL = {
  background: '{green.700}',
  borderColor: '{green.700}',
  hoverBackground: '{green.800}',
  hoverBorderColor: '{green.800}',
  activeBackground: '{green.900}',
  activeBorderColor: '{green.900}',
}

const READABLE_FILLED_BUTTONS = {
  primary: GREEN_FILL,
  success: GREEN_FILL,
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
