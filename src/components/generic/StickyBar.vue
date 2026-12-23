<script setup lang="ts">
/*
 * Pinned to the top while the page scrolls under it, for a player that must
 * stay in reach. Native sticky over the document scroller; the fade lets what
 * scrolls under dissolve.
 *
 * Goes straight inside the page's p-4 column: it stays pinned only while its
 * parent is on screen, and its margins reach the column's edges. They also
 * cancel its padding, so the spacing around it is unchanged.
 */
type Props = {
  /* For a bar that would take too much of a phone's screen */
  isStaticOnPhone?: boolean
}

defineProps<Props>()
</script>

<template>
  <div
    class="sticky top-0 z-10 -mx-4 -my-2 bg-(--p-content-background) px-4 py-2 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-4 after:bg-linear-to-b after:from-(--p-content-background) after:to-transparent"
    :class="{ 'max-xs:static max-xs:after:hidden': isStaticOnPhone }"
  >
    <slot />
  </div>
</template>
