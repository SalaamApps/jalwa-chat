// The console both the browser and React Native have, as the package builds without DOM types so a hook can't reach
// for window by mistake
declare const console: { error: (...data: unknown[]) => void; warn: (...data: unknown[]) => void }
