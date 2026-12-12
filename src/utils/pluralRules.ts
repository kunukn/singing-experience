import type { PluralizationRule } from 'vue-i18n'

/*
 * Arabic counts in six ways: none, one, two, 3–10, 11–99 and the rest. The
 * default rule of vue-i18n only tells 0, 1 and "more" apart, so it can never
 * give two its own word. A message written with all six forms, in this order,
 * gets the one Intl picks. Shorter messages keep the default rule.
 */
const ARABIC_FORMS: Intl.LDMLPluralRule[] = [
  'zero',
  'one',
  'two',
  'few',
  'many',
  'other',
]
const arabicCount = new Intl.PluralRules('ar')

export const pluralRules: Record<string, PluralizationRule> = {
  ar: (choice, choicesLength, defaultRule) => {
    if (choicesLength === ARABIC_FORMS.length) {
      return ARABIC_FORMS.indexOf(arabicCount.select(choice))
    }

    /* Same answer as the default for the one- and two-form messages in use */
    return defaultRule?.(choice, choicesLength) ?? (choice === 1 ? 0 : 1)
  },
}
