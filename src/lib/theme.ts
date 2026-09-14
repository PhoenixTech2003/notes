export type Theme = "light" | "dark" | "system"

export const THEME_STORAGE_KEY = "theme"
export const THEME_CHANGE_EVENT = "themechange"

/**
 * Runs before the first paint so the page never flashes the wrong theme, and
 * keeps the `dark` class in sync with the saved choice and the OS setting.
 */
export const themeScript = `(function(){try{var m=window.matchMedia("(prefers-color-scheme: dark)");var apply=function(){var t=localStorage.getItem("${THEME_STORAGE_KEY}");document.documentElement.classList.toggle("dark",t==="dark"||(t!=="light"&&m.matches))};apply();m.addEventListener("change",apply);window.addEventListener("storage",apply);window.addEventListener("${THEME_CHANGE_EVENT}",apply)}catch(e){}})()`
