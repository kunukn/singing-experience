<template>
  <!-- The gold star that marks a recommended option in a list and in the
       legend under it ("★ = a good place to start"). Decorative: the legend
       says what it means, so screen readers skip it. -->
  <i
    class="recommended-star pi pi-star-fill text-(--p-yellow-500) dark:text-(--p-yellow-400)"
    aria-hidden="true"
  />
</template>

<style scoped>
/*
 * The size of the text around it. PrimeVue fixes .pi at --p-icon-size (1rem)
 * outside any layer, where Tailwind's text-* can't reach it; a caller that
 * wants another size still can, with text-[…]!.
 */
.recommended-star {
  font-size: 1em;
}
</style>
