/**
 * Per-device display preferences, kept in the browser (no database involved). Pure module:
 * the root layout inlines BOOT_SCRIPT so they apply before the first paint.
 */

/** localStorage "1": the app opens with amounts hidden. Set in More → Settings. */
export const HIDE_ON_OPEN_KEY = "ft_hide_on_open";

/** sessionStorage "1" | "0": what the header eye was last set to, for this session only. */
export const HIDDEN_KEY = "ft_hide_amounts";

/**
 * Masks amounts before anything is painted. A localStorage HIDDEN_KEY is the header toggle's
 * old home, where it persisted forever; it is carried over to "Hide amounts on open" once, so
 * nobody who had amounts hidden sees them appear.
 */
export const BOOT_SCRIPT = `try{var l=localStorage,h="${HIDDEN_KEY}",o="${HIDE_ON_OPEN_KEY}";if(l.getItem(h)==="1"){l.setItem(o,"1");l.removeItem(h)}var s=sessionStorage.getItem(h);if(s==="1"||(s===null&&l.getItem(o)==="1"))document.documentElement.classList.add("amounts-hidden")}catch(e){}`;
