import { readSave, type SaveGame } from '../sim/save';

const MAIN = 'monument-breaker.save', BACKUP = 'monument-breaker.backup';

/** Der letzte gute Stand rueckt beim Speichern in die Sicherungskopie. Ohne Speicher (privater Modus) laeuft das Spiel trotzdem. */
export function writeSave(save: SaveGame) {
  try {
    const old = localStorage.getItem(MAIN);
    if (old && readSave(old)) localStorage.setItem(BACKUP, old);
    localStorage.setItem(MAIN, JSON.stringify(save));
    return true;
  } catch { return false; }
}

/** Haupt- und Sicherungsstand, soweit sie gueltig sind */
export function loadSaves(): SaveGame[] {
  try { return [MAIN, BACKUP].map((k) => readSave(localStorage.getItem(k))).filter((s) => s !== null); } catch { return []; }
}
