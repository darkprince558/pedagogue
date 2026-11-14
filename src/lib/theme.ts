export const ACCENTS = {
  indigo: "#6366f1",
  blue: "#0a84ff",
  violet: "#a855f7",
  pink: "#ec4899",
  teal: "#14b8a6",
  graphite: "#71717a",
} as const;

export const SETTINGS_KEY = "eb-settings";

/** Inlined in <head> so the theme and accent apply before first paint. */
export const THEME_BOOT_SCRIPT = `try{var s=JSON.parse(localStorage.getItem("${SETTINGS_KEY}")||"{}");var d=s.theme==="dark"||((!s.theme||s.theme==="system")&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);var a=${JSON.stringify(ACCENTS)}[s.accent];if(a)document.documentElement.style.setProperty("--accent",a)}catch(e){}`;
