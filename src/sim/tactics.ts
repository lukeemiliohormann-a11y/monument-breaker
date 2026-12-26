import type { ItemId } from './Economy';

/** Womit man ein Bauwerk vor allem abtraegt. Jede Taktik kommt auch allein ans Ziel, Synergien verbinden sie. */
export const TACTICS = {
  feinarbeit: ['meister_teeloeffel', 'meister_suppenkelle', 'loeffelgarde', 'ausbildung', 'erster_lehrling'],
  wucht: ['hammer', 'vorschlaghammer', 'meister_hammer', 'meister_vorschlaghammer', 'schmiedefeuer'],
  dauerfeuer: ['presslufthammer', 'meister_presslufthammer', 'schuttsauger', 'saugkraft', 'druckluft'],
  sprengen: ['dynamit', 'panzerfaust', 'sprengkraft', 'sprengradius', 'schnellladen', 'munitionsgurt', 'meister_dynamit', 'meister_panzerfaust', 'sprengmeister', 'zielfernrohr'],
  steuer: ['radlader', 'schaufelkunde', 'meister_suppenkelle', 'fuehrerschein', 'hydraulik', 'grosse_schaufel', 'fuhrpark'],
  automatik: ['erster_lehrling', 'ausbildung', 'raeumroboter', 'ladeflaeche', 'foerderband', 'nachtschicht', 'eingespielt', 'abbruchroboter', 'bagger'],
} as const satisfies Record<string, readonly ItemId[]>;
export type TacticId = keyof typeof TACTICS;

/** Was jede Taktik braucht: Griff und Baustelle */
export const BASICS: readonly ItemId[] = ['suppenkelle', 'fester_griff', 'schnelles_handgelenk', 'blick_fuer_risse', 'volltreffer', 'statikblick', 'kettenreaktion', 'werkstatt_niveau', 'schnelle_schuhe',
  'breiter_schlag', 'fallrichtung', 'sortieranlage', 'lastkahn', 'materialkunde', 'schwerer_aufprall', 'resonanz', 'muldenkipper', 'bogenschub', 'spolien', 'diamantmeissel'];
/** Schutt zu Fuss wegbringen. Wer den Radlader ausbaut, kommt ohne aus. */
export const ON_FOOT: readonly ItemId[] = ['groesserer_rucksack', 'truemmermagnet', 'schuttrutsche'];
