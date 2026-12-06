/// <reference types="vite/client" />

/** This build's identity, injected by the craken-release plugin in vite.config.ts. */
declare const __CRAKEN_BUILD__: import('./updates/types').BuildIdentity

declare module 'virtual:craken-export-assets' {
  export const runtimeJS: string
  export const sceneJS: string
  export const threeFiles: Record<string, string>
  export const threeLicense: string
}
