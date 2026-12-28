import balance from '../data/balance.json';
import type { Chain } from './ChainTracker';
import { BUILDING_IDS, Economy, NODE_IDS, TOOL_IDS, type BuildingId, type NodeId, type ToolId } from './Economy';

export const SAVE_VERSION = 1;

export interface SaveGame {
  version: typeof SAVE_VERSION;
  building: BuildingId;
  seed: number;
  time: number;
  economy: { money: number; levels: Record<NodeId, number>; tools: ToolId[]; tool: ToolId; building: number; stones?: number; records?: Partial<Record<BuildingId, number>> };
  /** Lebenspunkte je Bauteil, 0 heisst weg */
  hp: number[];
  sold: number;
  /** x, y, z, Menge, Kette. Fallende Teile stehen hier schon als Haufen. */
  heaps: [number, number, number, number, number][];
  bag: [number, number][];
  chains: Chain[];
  player: { pos: [number, number, number]; yaw: number; pitch: number };
}

/** Mehr Stufen kann kein ehrlicher Spielstand haben. Ein eingeschleuster soll das Spiel nicht lahmlegen. */
const ENDLESS = 1000;
const num = (v: unknown, min = -Infinity): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min;
const nums = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every((x) => num(x));

/** Gibt den Spielstand nur zurueck, wenn er vollstaendig ist und die Substanz stimmt */
export function readSave(text: string | null): SaveGame | null {
  if (!text) return null;
  try {
    const s = JSON.parse(text) as SaveGame;
    if (s.version !== SAVE_VERSION || !BUILDING_IDS.includes(s.building) || !num(s.seed, 0) || !num(s.time, 0) || !num(s.sold, 0)) return null;
    const e = s.economy;
    // Knoten, die es beim Speichern noch nicht gab
    e.levels = { ...new Economy().levels, ...e.levels };
    if (!num(e.money, 0) || !num(e.building, 0) || !BUILDING_IDS[e.building] || (e.stones !== undefined && !num(e.stones, 0)) || (e.records !== undefined && !Object.entries(e.records).every(([id, n]) => BUILDING_IDS.includes(id as BuildingId) && num(n, 0))) || !NODE_IDS.every((id) => Number.isInteger(e.levels[id]) && e.levels[id] >= 0 && e.levels[id] <= (balance.nodes[id].max ?? ENDLESS))) return null;
    if (!Array.isArray(e.tools) || e.tools.length > TOOL_IDS.length || !e.tools.every((t) => TOOL_IDS.includes(t)) || !e.tools.includes(e.tool)) return null;
    if (!Array.isArray(s.hp) || !s.hp.every((h) => num(h, 0)) || !Array.isArray(s.heaps) || !s.heaps.every((h) => nums(h, 5) && h[3] >= 0)) return null;
    if (!Array.isArray(s.bag) || !s.bag.every((b) => nums(b, 2) && b[1] >= 0) || !Array.isArray(s.chains) || !s.chains.every((c) => num(c.start) && num(c.amount, 0) && (c.cashed === undefined || num(c.cashed, 0)))) return null;
    if (!nums(s.player.pos, 3) || !num(s.player.yaw) || !num(s.player.pitch)) return null;
    const { substance, hardness } = balance.buildings[s.building];
    const add = (list: number[]) => list.reduce((a, b) => a + b, 0);
    const total = add(s.hp) / hardness + add(s.heaps.map((h) => h[3])) + add(s.bag.map((b) => b[1])) + s.sold;
    return Math.abs(total - substance) <= substance * 0.001 ? s : null;
  } catch { return null; }
}
