// React-free text helpers shared by the SPA and the worker.

/** Lowercase, strip accents and trim ("Parañaque " → "paranaque"). */
export const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
