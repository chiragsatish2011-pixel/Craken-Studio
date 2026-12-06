/// <reference types="vite/client" />

declare module 'virtual:craken-export-assets' {
  export const runtimeJS: string
  export const sceneJS: string
  export const threeFiles: Record<string, string>
  export const threeLicense: string
}
