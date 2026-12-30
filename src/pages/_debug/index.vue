<!--
  Developer index, linked from Settings on localhost only: every page under
  /_debug, read from the router so a new debug page shows up here on its own.
  Each page describes itself with `debugDescription` in its <route> block. Copy
  is English only on purpose: only developers see it.
-->
<script setup lang="ts">
import { games, hiddenPrograms, tools } from '@/constants/programs'

const DEBUG_PREFIX = '/_debug/'

type DebugPage = { path: string; label: string; description?: string }

const pages: DebugPage[] = useRouter()
  .getRoutes()
  .filter(
    (route) =>
      route.path.startsWith(DEBUG_PREFIX) && route.path !== DEBUG_PREFIX,
  )
  .map((route) => {
    const slug = route.path.slice(DEBUG_PREFIX.length)

    return {
      path: route.path,
      label: slug.charAt(0).toUpperCase() + slug.slice(1).replaceAll('-', ' '),
      description: route.meta.debugDescription,
    }
  })
  .sort((a, b) => a.label.localeCompare(b.label))

/*
 * A debug page belongs to the program whose route it repeats, alone or as a
 * prefix: /_debug/notes-overview is the Notes tool (/notes). The hyphen keeps
 * /notes from claiming /note-rush.
 */
function isPageOf(page: DebugPage, programRoute: string) {
  const debugPath = `${DEBUG_PREFIX}${programRoute.slice(1)}`

  return page.path === debugPath || page.path.startsWith(`${debugPath}-`)
}

function pagesOf(programList: { route: string }[]) {
  return pages.filter((page) =>
    programList.some((program) => isPageOf(page, program.route)),
  )
}

const toolPages = pagesOf([...tools, ...hiddenPrograms])
const gamePages = pagesOf(games)
const iconPages = pages.filter(
  (page) => page.path.endsWith('/icons') || page.path.endsWith('-icons'),
)
const groupedPaths = new Set(
  [...toolPages, ...gamePages, ...iconPages].map((page) => page.path),
)

/* Tools and Games show how many pages they list. Icons is a single page, and
 * Other's count would leave out the Rainbow link below its pages. */
const groups = [
  { title: 'Tools', pages: toolPages, isCounted: true },
  { title: 'Games', pages: gamePages, isCounted: true },
  { title: 'Icons', pages: iconPages },
  {
    title: 'Other',
    pages: pages.filter((page) => !groupedPaths.has(page.path)),
  },
]

/* The app root, not the router base: with hash history a hash-only change
 * would not reload the page. */
const rainbowHref = `${import.meta.env.BASE_URL}?debug_rainbow=1`

const linkClass =
  'font-semibold text-(--app-green-text) underline underline-offset-4'
</script>

<template>
  <div data-page="debug" class="gap-8 pb-12">
    <h1 class="text-2xl font-semibold">Debug pages</h1>

    <section
      v-for="group in groups"
      :key="group.title"
      class="flex flex-col gap-3"
      :data-group="group.title"
    >
      <h2 class="text-lg font-semibold">
        {{ group.title }}
        <template v-if="group.isCounted">({{ group.pages.length }})</template>
      </h2>
      <ul class="flex flex-col gap-4">
        <li
          v-for="page in group.pages"
          :key="page.path"
          class="flex flex-col gap-0.5"
        >
          <RouterLink :to="page.path" :class="linkClass">
            {{ page.label }}
          </RouterLink>
          <span
            v-if="page.description"
            class="text-sm text-(--p-text-muted-color)"
          >
            {{ page.description }}
          </span>
        </li>
        <li v-if="group.title === 'Other'" class="flex flex-col gap-0.5">
          <!-- A full page load, not a RouterLink: main.ts checks for the flag
               only at startup. It matches anywhere in the URL, so this works
               with hash routing too. -->
          <a :href="rainbowHref" :class="linkClass"> Rainbow outlines </a>
          <span class="text-sm text-(--p-text-muted-color)">
            Reloads the app with every element outlined.
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>
