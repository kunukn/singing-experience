/* The boot guard inline script in index.html */
type BootGuard = {
  report: (reason: unknown) => void
  show: (title: string) => void
  started: () => void
}

declare global {
  interface Window {
    app: Record<string, unknown> & { bootGuard?: BootGuard }
  }
}

self.app = self.app || {}
