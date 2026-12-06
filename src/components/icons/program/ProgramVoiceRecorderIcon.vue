<template>
  <ProgramIconTile hue="purple">
    <!-- A mic beside a small bar chart: sing a song, then see how it went.
         Bars, not a pitch line, so it doesn't read as the Pitch Detector;
         uneven, so they don't read as signal strength -->
    <rect x="7" y="9" width="8" height="13" rx="4" fill="var(--icon-strong)" />
    <path
      d="M9.5 13.5h3M9.5 16.5h3"
      stroke="var(--icon-light)"
      stroke-width="1.5"
      opacity="0.75"
    />
    <path
      d="M4.5 18.5a6.5 6.5 0 0 0 13 0M11 25v5M7.5 30h7"
      stroke="var(--icon-strong)"
      stroke-width="2.5"
    />
    <path
      d="M20.5 10v20.5h16"
      stroke="var(--icon-strong)"
      stroke-width="1.5"
      opacity="0.5"
    />
    <rect
      x="23"
      y="21"
      width="3.5"
      height="8"
      rx="1.25"
      fill="var(--icon-strong)"
    />
    <rect
      x="28"
      y="13"
      width="3.5"
      height="16"
      rx="1.25"
      fill="var(--icon-strong)"
    />
    <rect
      x="33"
      y="17.5"
      width="3.5"
      height="11.5"
      rx="1.25"
      fill="var(--icon-strong)"
    />
  </ProgramIconTile>
</template>
