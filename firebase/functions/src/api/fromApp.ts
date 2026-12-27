/**
 * Every request of the app carries `X-Material-Music: 1`. Apps installed before the rename (Dec 2026)
 * still send the old name, so both are taken; the old one can go once every phone has updated.
 */
const NAMES = ['x-material-music', 'x-pelagic']

/** for `access-control-allow-headers` */
export const APP_HEADERS = NAMES.join(', ')

export const fromApp = (header: (name: string) => string | string[] | null | undefined): boolean => NAMES.some((n) => header(n) === '1')
