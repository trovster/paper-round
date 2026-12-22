const NS = 'paper-round:'
const read = (key: string) => { try { return localStorage.getItem(NS + key) } catch { return null } }
const write = (key: string, value: string) => { try { localStorage.setItem(NS + key, value) } catch { /* Storage may be full or switched off. */ } }

/** The most anybody has been paid, in pence. Anything that isn't a sensible number starts fresh. */
export const readBest = () => { const v = Number(read('best')); return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0 }
export const saveBest = (pence: number) => write('best', String(pence))
export const readMuted = () => read('muted') === '1'
export const saveMuted = (muted: boolean) => write('muted', muted ? '1' : '0')
