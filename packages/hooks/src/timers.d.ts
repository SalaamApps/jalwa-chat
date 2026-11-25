// The timers every runtime the hooks run in has, the browser and React Native, as the package takes no platform types
declare function setTimeout(callback: () => void, delay: number): unknown
declare function clearTimeout(timer: unknown): void
