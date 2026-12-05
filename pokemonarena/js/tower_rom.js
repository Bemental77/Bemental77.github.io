// pokemonarena/js/tower_rom.js -- the ROM bytes the hub draws from, kept for the Tower's sets (tower_sets.js reads the gym leaders' parties from them).
//
// tower_screen.js hands the bytes in when the hub's screen is made (the page makes it right after loading the ROM, before the Tower's code is loaded); tower_sets.js, which the Tower's session loads later,
// reads them. A module of its own with no imports, so that the hub's screen does not load the Tower's engine just to pass the bytes on. Nothing is copied or stored: the reference only.

let bytes = null;
/** Keep `rom` (a Uint8Array of the ROM) for the Tower's sets. Anything that is not a byte array is ignored. */
export function useRom(rom) { if (rom instanceof Uint8Array && rom.length > 0) bytes = rom; }
/** The ROM bytes last kept, or null. */
export const romBytes = () => bytes;
