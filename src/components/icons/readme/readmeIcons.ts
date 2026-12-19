import type { Component } from 'vue'
import ReadmeDependencySafetyIcon from './ReadmeDependencySafetyIcon.vue'
import ReadmeLanguagesIcon from './ReadmeLanguagesIcon.vue'
import ReadmeMicDeniedIcon from './ReadmeMicDeniedIcon.vue'
import ReadmeMicPermissionIcon from './ReadmeMicPermissionIcon.vue'
import ReadmeNoSoundAndroidIcon from './ReadmeNoSoundAndroidIcon.vue'
import ReadmeNoSoundIphoneIcon from './ReadmeNoSoundIphoneIcon.vue'
import ReadmeOfflineIcon from './ReadmeOfflineIcon.vue'
import ReadmePrivacyIcon from './ReadmePrivacyIcon.vue'
import ReadmeRunItYourselfIcon from './ReadmeRunItYourselfIcon.vue'
import ReadmeSoundStopsIcon from './ReadmeSoundStopsIcon.vue'
import ReadmeTroubleshootingIcon from './ReadmeTroubleshootingIcon.vue'
import ReadmeTryItIcon from './ReadmeTryItIcon.vue'
import ReadmeWhatsInsideIcon from './ReadmeWhatsInsideIcon.vue'
import ReadmeWrongMicIcon from './ReadmeWrongMicIcon.vue'
import ReadmeWrongOutputIcon from './ReadmeWrongOutputIcon.vue'

/*
 * README and docs/TROUBLESHOOTING.md heading icons, in reading order. Only the
 * export test and the icons debug page use them: each becomes
 * docs/icons/<slug>.svg. Troubleshooting shares one hue so it reads as a group.
 */
export const readmeIcons: { slug: string; name: string; icon: Component }[] = [
  { slug: 'try-it', name: 'Try It', icon: ReadmeTryItIcon },
  { slug: 'whats-inside', name: "What's Inside", icon: ReadmeWhatsInsideIcon },
  { slug: 'offline', name: 'Offline & Installable', icon: ReadmeOfflineIcon },
  { slug: 'languages', name: 'Languages', icon: ReadmeLanguagesIcon },
  { slug: 'privacy', name: 'Your Privacy', icon: ReadmePrivacyIcon },
  {
    slug: 'run-it-yourself',
    name: 'Run It Yourself',
    icon: ReadmeRunItYourselfIcon,
  },
  {
    slug: 'dependency-safety',
    name: 'Dependency safety',
    icon: ReadmeDependencySafetyIcon,
  },
  {
    slug: 'troubleshooting',
    name: 'Troubleshooting',
    icon: ReadmeTroubleshootingIcon,
  },
  { slug: 'mic-denied', name: 'Mic denied', icon: ReadmeMicDeniedIcon },
  {
    slug: 'mic-permission',
    name: 'iOS keeps asking',
    icon: ReadmeMicPermissionIcon,
  },
  {
    slug: 'no-sound-iphone',
    name: 'No sound, iPhone',
    icon: ReadmeNoSoundIphoneIcon,
  },
  { slug: 'sound-stops', name: 'Sound stops', icon: ReadmeSoundStopsIcon },
  {
    slug: 'no-sound-android',
    name: 'No sound, Android',
    icon: ReadmeNoSoundAndroidIcon,
  },
  { slug: 'wrong-output', name: 'Wrong output', icon: ReadmeWrongOutputIcon },
  { slug: 'wrong-mic', name: 'Wrong mic', icon: ReadmeWrongMicIcon },
]
