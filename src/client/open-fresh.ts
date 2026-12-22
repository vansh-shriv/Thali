/**
 * Opens a page by loading it in full. Used when someone signs in or out, so that nothing belonging to the previous
 * session is left in memory.
 */
export const openFresh = (path: string) => window.location.assign(path);
