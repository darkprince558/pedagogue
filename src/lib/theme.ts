/** Pen colours. */
export const ACCENTS = {
  blue: "#2443c9",
  black: "#3a4252",
  green: "#17743a",
  purple: "#7a2fb5",
  pink: "#c02672",
} as const;

export const SETTINGS_KEY = "eb-settings";

/** Inlined in <head> so the theme and accent apply before first paint. */
export const THEME_BOOT_SCRIPT = `try{var s=JSON.parse(localStorage.getItem("${SETTINGS_KEY}")||"{}");var d=s.theme==="dark"||((!s.theme||s.theme==="system")&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);var a=${JSON.stringify(ACCENTS)}[s.accent];if(a)document.documentElement.style.setProperty("--accent-base",a)}catch(e){}`;
