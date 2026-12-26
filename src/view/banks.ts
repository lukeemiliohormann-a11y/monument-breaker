import * as synth from './synth';

/** Feste Abtastrate, damit die Klaenge schon vor dem ersten Klick gerechnet werden koennen */
export const RATE = 48000;

export type BaseBank = 'space' | 'wind' | 'stein' | 'holz' | 'ting' | 'snap' | 'creak' | 'break' | 'boom' | 'thud' | 'chime' | 'coin' | 'step' | 'clang' | 'hammer' | 'sledge' | 'chalk' | 'radio';
export type FallBank = 'rumble' | 'gust' | 'patter';
export type PlazaBank = 'bronze' | 'groan' | 'birds' | 'city';
export type ParkBank = 'leaves' | 'dawn' | 'timber' | 'planks';
/** Sprengwaffen und Raeumgeraet */
export type GearBank = 'blast' | 'launch' | 'stick' | 'beep' | 'drill' | 'vacuum' | 'motor' | 'belt' | 'diesel';
/** Eisen und Glas des Kristallpalasts */
export type HallBank = 'iron' | 'glass' | 'shatter' | 'hum';
type List<T> = readonly (readonly [T, number, (rate: number, variant: number) => synth.Wave])[];

/** Klingt ueberall, das Dringendste zuerst */
export const BASE: List<BaseBank> = [
  ['space', 1, synth.space], ['stein', 7, synth.stoneHit], ['ting', 5, synth.spoonTing], ['step', 5, synth.step], ['snap', 4, synth.snap], ['chalk', 4, synth.chalk], ['holz', 7, synth.woodHit],
  ['creak', 3, (r, i) => synth.creak(r, i, 0.7)], ['break', 4, synth.breakStone], ['thud', 6, synth.thud], ['boom', 2, synth.boom], ['chime', 1, synth.chime], ['coin', 1, synth.coin], ['radio', 2, synth.radio],
  ['clang', 5, synth.ladleClang], ['hammer', 6, synth.hammerBlow], ['sledge', 5, synth.sledgeBlow], ['wind', 1, synth.wind],
];
/** Gehoert zu jedem Einsturz im fertigen Aussehen */
export const FALL: List<FallBank> = [['rumble', 2, synth.rumble], ['patter', 2, synth.patter], ['gust', 1, synth.gust]];
export const GEAR: List<GearBank> = [['stick', 3, synth.stick], ['beep', 1, synth.beep], ['blast', 4, synth.blast], ['drill', 6, synth.drill], ['launch', 2, synth.launch], ['vacuum', 1, synth.vacuum], ['motor', 1, synth.motor], ['belt', 1, synth.conveyor], ['diesel', 1, synth.diesel]];
/** Klingt nur auf dem Pariser Platz */
export const PLAZA: List<PlazaBank> = [['city', 1, synth.city], ['birds', 1, synth.birds], ['groan', 2, synth.groan], ['bronze', 5, synth.bronze]];
/** Klingt nur im Park ums Kassenhaus */
export const PARK: List<ParkBank> = [['leaves', 1, synth.leaves], ['dawn', 1, synth.dawn], ['timber', 3, synth.timber], ['planks', 3, synth.planks]];
export const HALL: List<HallBank> = [['iron', 7, synth.ironHit], ['glass', 7, synth.glassHit], ['shatter', 6, synth.shatter], ['hum', 1, synth.glassHum]];
export const SETS = { base: BASE, gear: GEAR, fall: FALL, platz: PLAZA, park: PARK, halle: HALL };
export type BankSet = keyof typeof SETS;
export interface Baked { name: BaseBank | GearBank | FallBank | PlazaBank | ParkBank | HallBank; wave: synth.Wave }
