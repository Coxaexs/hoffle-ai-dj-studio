/** The studio may sit under a path of another site ("/somewhere/"), so every address is relative to the page's own. */
export const at = (path: string): string => new URL(path.replace(/^\//, ''), document.baseURI).toString();
export const socketAt = (path: string): string => at(path).replace(/^http/, 'ws');

/**
 * One booth that several people hear and steer over the internet (served with <html data-shared>):
 * only the booth itself, none of this computer's files, recordings or settings, and a longer sound buffer.
 */
export const SHARED: boolean = 'shared' in document.documentElement.dataset;
