<template>
  <ProgramIconTile hue="rose">
    <!-- Three recordings stacked on a timeline, each coming in later: clips,
         not the wavy lines of the Grace Kelly Challenge. The middle one is
         yours, so it is the bold one and shows its sound -->
    <rect
      x="6"
      y="8"
      width="19"
      height="6"
      rx="3"
      fill="var(--icon-strong)"
      opacity="0.45"
    />
    <rect
      x="10"
      y="16"
      width="22"
      height="9"
      rx="4.5"
      fill="var(--icon-strong)"
    />
    <path
      d="M15 19.5v2M18 18.5v4M21 19.5v2M24 18v5M27 19.5v2"
      stroke="var(--icon-light)"
      stroke-width="1.5"
    />
    <rect
      x="16"
      y="27"
      width="18"
      height="6"
      rx="3"
      fill="var(--icon-strong)"
      opacity="0.45"
    />
  </ProgramIconTile>
</template>
