import type { PoseCm, Settings, SplatInfo } from "./types";

export interface Presence {
  tv: number;
  phone: number;
}

export interface SharedState {
  settings: Settings;
  pose: PoseCm | null;
  presence: Presence;
  splat: SplatInfo | null;
}

export type ClientHello = { type: "hello"; role: "tv" | "phone" };

export type ClientToServer =
  | ClientHello
  | { type: "pose"; pose: PoseCm }
  | { type: "settings"; settings: Partial<Settings> }
  | { type: "command"; action: "recenter" | "resetSplat" | "rotateSplat" }
  | { type: "splat"; splat: SplatInfo | null };

export type ServerToClient =
  | { type: "welcome"; role: "tv" | "phone"; state: SharedState }
  | { type: "presence"; presence: Presence }
  | { type: "pose"; pose: PoseCm }
  | { type: "settings"; settings: Settings }
  | { type: "command"; action: "recenter" | "resetSplat" | "rotateSplat" }
  | { type: "splat"; splat: SplatInfo | null };

export interface ServerInfo {
  port: number;
  https: boolean;
  ips: string[];
  phoneUrls: string[];
  tvUrls: string[];
}
