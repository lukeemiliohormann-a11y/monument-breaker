import type { ToolId } from '../sim/Economy';

export interface Feel {
  /** Splitter: Zahl, Tempo, Groesse */
  chips: number; speed: number; size: number;
  puffs: number; dust: number;
  kick: number; shake: number;
  label: number;
  /** Klang: Lage des Steins, Lautstaerke, eigene Stimme */
  rate: number; gain: number; voice: 'ting' | 'clang' | 'hammer' | 'sledge' | 'drill'; voiceGain: number;
}

/** Jedes groessere Werkzeug veraendert Ton, Splitter, Staub, Ruck und Zahl. Reines Gefuehl, keine Balance. */
export type HandTool = Exclude<ToolId, 'dynamit' | 'panzerfaust' | 'schuttsauger'>;
export const FEEL: Record<HandTool, Feel> = {
  teeloeffel: { chips: 8, speed: 2.3, size: 0.034, puffs: 3, dust: 0.24, kick: 0.32, shake: 0.09, label: 0.15, rate: 1, gain: 0.75, voice: 'ting', voiceGain: 0.24 },
  suppenkelle: { chips: 15, speed: 2.9, size: 0.046, puffs: 5, dust: 0.36, kick: 0.55, shake: 0.17, label: 0.185, rate: 0.86, gain: 0.8, voice: 'clang', voiceGain: 0.34 },
  hammer: { chips: 24, speed: 3.9, size: 0.062, puffs: 8, dust: 0.55, kick: 0.95, shake: 0.27, label: 0.23, rate: 0.72, gain: 0.6, voice: 'hammer', voiceGain: 0.85 },
  vorschlaghammer: { chips: 42, speed: 5.2, size: 0.085, puffs: 14, dust: 0.9, kick: 1.7, shake: 0.44, label: 0.31, rate: 0.58, gain: 0.6, voice: 'sledge', voiceGain: 1.05 },
  presslufthammer: { chips: 9, speed: 4.4, size: 0.055, puffs: 3, dust: 0.62, kick: 0.42, shake: 0.13, label: 0.2, rate: 0.8, gain: 0.34, voice: 'drill', voiceGain: 0.8 },
};
