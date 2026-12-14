<template>
  <ProgramIconTile hue="lime">
    <!-- A mic with sparkles: your voice, made fun. Sparkles, not bars or a
         line, so it doesn't read as the Song Analyser or a pitch chart.
         Lime, not red or rose: the Song Analyser's mic is red, and lime has
         the widest gap to every other program's hue -->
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
    <!-- Four-pointed stars: one big, two small -->
    <path
      d="M28 10c.6 4.2 2.3 5.9 6.5 6.5-4.2.6-5.9 2.3-6.5 6.5-.6-4.2-2.3-5.9-6.5-6.5 4.2-.6 5.9-2.3 6.5-6.5z"
      fill="var(--icon-strong)"
    />
    <path
      d="M33 23.5c.3 2 1.1 2.8 3.1 3.1-2 .3-2.8 1.1-3.1 3.1-.3-2-1.1-2.8-3.1-3.1 2-.3 2.8-1.1 3.1-3.1z"
      fill="var(--icon-strong)"
      opacity="0.7"
    />
    <path
      d="M23.5 25.5c.25 1.6.9 2.25 2.5 2.5-1.6.25-2.25.9-2.5 2.5-.25-1.6-.9-2.25-2.5-2.5 1.6-.25 2.25-.9 2.5-2.5z"
      fill="var(--icon-strong)"
      opacity="0.5"
    />
  </ProgramIconTile>
</template>
