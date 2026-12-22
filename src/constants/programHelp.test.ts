import { describe, expect, test } from 'vitest'
import { programControls } from './programControls'
import { programHelpByKey } from './programHelp'
import { games, hiddenPrograms, programs, tools } from './programs'

/* Eager-load every locale so a missing help string fails here, not on screen */
const localeModules = import.meta.glob<{ default: Record<string, unknown> }>(
  '@/locales/*.json',
  { eager: true },
)
const messagesByLocale = Object.fromEntries(
  Object.entries(localeModules).map(([path, module]) => [
    path.match(/([a-z]+)\.json$/)![1],
    module.default,
  ]),
)
const locales = Object.keys(messagesByLocale)

function lookUp(messages: Record<string, unknown>, key: string) {
  return key
    .split('.')
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown> | undefined)?.[part],
      messages,
    )
}

function requiredHelpKeys() {
  const keys = [
    'programHelp.buttonLabel',
    'programHelp.howTo',
    'programHelp.terms',
    'programHelp.controls',
  ]
  for (const [programKey, help] of Object.entries(programHelpByKey)) {
    for (let step = 1; step <= help.stepCount; step++) {
      keys.push(`programHelp.${programKey}.step${step}`)
    }
    if (help.descriptionKey) keys.push(help.descriptionKey)
    for (const term of help.terms) {
      keys.push(`glossary.${term}.name`, `glossary.${term}.description`)
    }
    for (const control of help.controls ?? []) {
      keys.push(
        programControls[control].labelKey,
        help.ownControlText?.includes(control)
          ? `programHelp.${programKey}.controls.${control}`
          : `controls.${control}.description`,
      )
    }
  }

  return [...new Set(keys)]
}

describe('program help', () => {
  test('should have a guide for every program', () => {
    const programKeys = [
      ...programs,
      ...games,
      ...tools,
      ...hiddenPrograms,
    ].map((program) => program.key)

    /* `home` and `records` are guides for pages that aren't programs */
    expect(Object.keys(programHelpByKey).toSorted()).toEqual(
      [...programKeys, 'home', 'records'].toSorted(),
    )
  })

  /* A toggle no help lists has a description nobody reads */
  test("should explain every toggle in some program's help", () => {
    const explained = new Set<string>(
      Object.values(programHelpByKey).flatMap((help) => help.controls ?? []),
    )

    expect(
      Object.keys(programControls).filter((key) => !explained.has(key)),
    ).toEqual([])
  })

  /* Own words for a control the help doesn't list would never show */
  test('should only reword controls the program lists', () => {
    const unlisted = Object.entries(programHelpByKey).flatMap(
      ([programKey, help]) =>
        (help.ownControlText ?? [])
          .filter((control) => !help.controls?.includes(control))
          .map((control) => `${programKey}.${control}`),
    )

    expect(unlisted).toEqual([])
  })

  test.each(locales)('should have every help string in %s', (locale) => {
    const missing = requiredHelpKeys().filter((key) => {
      const value = lookUp(messagesByLocale[locale], key)

      return typeof value !== 'string' || value.trim() === ''
    })

    expect(missing).toEqual([])
  })
})
