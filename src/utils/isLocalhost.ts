const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]'])

/* For developer-only extras. Singers never see them, so they aren't translated. */
export const isLocalhost = LOCAL_HOSTNAMES.has(location.hostname)
