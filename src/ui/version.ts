// Round 5: which build this is. Set at build time (vite.config.ts): the CI run number and the commit.
declare const __APP_BUILD__: string;
declare const __APP_COMMIT__: string;
export const APP_BUILD = typeof __APP_BUILD__ === 'string' ? __APP_BUILD__ : 'dev';
export const APP_COMMIT = typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : 'dev';
export function versionLine(): string { return `Version 0.5.${APP_BUILD} · ${APP_COMMIT}`; }
