<!--
  Developer index, unlinked: every page under /_debug, read from the router so
  a new debug page shows up here on its own. Each page describes itself with
  `debugDescription` in its <route> block. Copy is English only on purpose:
  only developers see it.
-->
<script setup lang="ts">
const DEBUG_PREFIX = '/_debug/'

const pages = useRouter()
  .getRoutes()
  .filter((route) => route.path.startsWith(DEBUG_PREFIX))
  .map((route) => {
    const slug = route.path.slice(DEBUG_PREFIX.length)

    return {
      path: route.path,
      label: slug.charAt(0).toUpperCase() + slug.slice(1).replaceAll('-', ' '),
      description: route.meta.debugDescription,
    }
  })
  .sort((a, b) => a.label.localeCompare(b.label))

/* The app root, not the router base: with hash history a hash-only change
 * would not reload the page. */
const rainbowHref = `${import.meta.env.BASE_URL}?debug_rainbow=1`

const linkClass =
  'font-semibold text-(--p-primary-color) underline underline-offset-4'
</script>

<template>
  <div data-page="debug" class="gap-6 pb-12">
    <h1 class="text-2xl font-semibold">Debug pages</h1>
    <ul class="flex flex-col gap-4">
      <li v-for="page in pages" :key="page.path" class="flex flex-col gap-0.5">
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
      <li class="flex flex-col gap-0.5">
        <!-- A full page load, not a RouterLink: main.ts checks for the flag
             only at startup. It matches anywhere in the URL, so this works
             with hash routing too. -->
        <a :href="rainbowHref" :class="linkClass"> Rainbow outlines </a>
        <span class="text-sm text-(--p-text-muted-color)">
          Reloads the app with every element outlined.
        </span>
      </li>
    </ul>
  </div>
</template>
