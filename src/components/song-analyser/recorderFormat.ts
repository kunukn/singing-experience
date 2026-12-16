/* Recorded takes are WAV. WebM, Ogg and MP4 also cover takes saved by the
 * earlier MediaRecorder version, which still reload from storage; the rest are
 * common types of uploaded files. */
export function fileExtensionFor(mimeType: string): string {
  if (mimeType.startsWith('audio/mp4')) return 'm4a'
  if (mimeType.startsWith('audio/x-m4a')) return 'm4a'
  if (mimeType.startsWith('audio/webm')) return 'webm'
  if (mimeType.startsWith('audio/ogg')) return 'ogg'
  if (mimeType.startsWith('audio/wav')) return 'wav'
  if (mimeType.startsWith('audio/x-wav')) return 'wav'
  if (mimeType.startsWith('audio/mpeg')) return 'mp3'
  if (mimeType.startsWith('audio/flac')) return 'flac'
  if (mimeType.startsWith('audio/x-flac')) return 'flac'
  if (mimeType.startsWith('audio/aac')) return 'aac'

  /* Audio-only WebM is the common default when a browser names no type. */
  return 'webm'
}

/* voice-recording-2026-11-04-1530.m4a, in the singer's own time zone. A
 * suffix names a version of the take: voice-recording-2026-11-04-1530-echo.wav */
export function takeFileName(
  mimeType: string,
  recordedAt: Date,
  suffix?: string,
): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const date = [
    recordedAt.getFullYear(),
    pad(recordedAt.getMonth() + 1),
    pad(recordedAt.getDate()),
  ].join('-')
  const time = `${pad(recordedAt.getHours())}${pad(recordedAt.getMinutes())}`

  const name = suffix ? `${date}-${time}-${suffix}` : `${date}-${time}`

  return `voice-recording-${name}.${fileExtensionFor(mimeType)}`
}

/* "576 kB" / "5.8 MB", in decimal units like the "MB a minute" copy. */
export function formatFileSize(bytes: number, locale: string): string {
  const kilobytes = Math.max(1, Math.round(bytes / 1e3))
  /* Decided after rounding, so 999.6 kB reads "1 MB" and not "1,000 kB". */
  const isUnderMegabyte = kilobytes < 1000

  const size = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: isUnderMegabyte ? 'kilobyte' : 'megabyte',
    unitDisplay: 'short',
    maximumFractionDigits: isUnderMegabyte ? 0 : 1,
  }).format(isUnderMegabyte ? kilobytes : bytes / 1e6)

  /* No-break space, so a wrapping button never splits "348" from "kB". Some
   * locales (fr) already use one. */
  return size.replaceAll(' ', ' ')
}

/* Floors, so a take counts up 0:00, 0:01 … and reads 1:00 only at the limit */
export function formatClock(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = String(totalSeconds % 60).padStart(2, '0')

  return `${minutes}:${seconds}`
}
