import { HttpService } from "./Http";

export interface RoomBattle {
  attempt: number;
  hp: number;
  players: Record<number, number>;
  target: number | null;
  nextAt: number;
  fired?: boolean;
  chargeHits?: number;
  chargeRequired?: number;
  shieldHp?: number;
  actor: number | null;
  shotBearing?: number | null;
  dodgeSide?: number;
  event: "start" | "idle" | "aim" | "fire" | "charge-hit" | "hurt" | "dodge" | "miss" | "blocked" | "rescue" | "interrupt" | "hit";
  status: "active" | "lost" | "won";
}

export interface RoomState {
  id: string;
  phase: "waiting" | "intro" | "searching" | "found" | "battling" | "answering" | "finished";
  version: number;
  completed: number;
  intro: { durationMs: number; remainingMs: number } | null;
  total: number;
  mode: "qr" | "image";
  canAnswer: boolean;
  place: string | null;
  question: string | null;
  hint: string | null;
  finder: string | null;
  battle?: RoomBattle | null;
  players: Array<{ id: number; name: string; found: boolean }>;
}

export interface RoomSession {
  token: string;
  playerId?: number;
}

interface RoomResponse {
  room: RoomState;
}

export type RoomAction = "start" | "skip-intro" | "find" | "image-found" | "battle" | "answer";

export class RoomService extends HttpService {
  async create() {
    const { data } = await this.axios.post<RoomResponse & RoomSession>("/rooms");
    return data;
  }

  async remove(id: string, token: string) {
    await this.axios.delete("/rooms/" + id, this.auth(token));
  }

  async join(id: string, name: string) {
    const { data } = await this.axios.post<RoomResponse & RoomSession>("/rooms/" + id + "/join", { name });
    return data;
  }

  async state(id: string, token: string, visible?: boolean) {
    const options = visible === undefined ? this.auth(token) : { ...this.auth(token), params: { ar: visible ? 1 : 0 } };
    const { data } = await this.axios.get<RoomResponse>("/rooms/" + id, options);
    return data.room;
  }

  async action(id: string, token: string, action: RoomAction, body: object = {}) {
    const { data } = await this.axios.post<RoomResponse>("/rooms/" + id + "/" + action, body, this.auth(token));
    return data.room;
  }

  async imageTarget(id: string, token: string, checkpoint: number) {
    const { data } = await this.axios.get<{ image: string }>(
      "/rooms/" + id + "/image-target/" + checkpoint, this.auth(token),
    );
    return data.image;
  }

  private auth(token: string) {
    return { headers: { Authorization: "Bearer " + token }, timeout: 5000 };
  }
}

export function roomError(error: any, fallback: string): string {
  const data = error.response?.data;
  const validation = Object.values(data?.errors || {})[0] as string[] | undefined;
  return validation?.[0] || data?.message || fallback;
}
