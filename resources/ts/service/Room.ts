import { HttpService } from "./Http";

export interface RoomState {
  id: string;
  phase: "waiting" | "searching" | "answering" | "finished";
  version: number;
  completed: number;
  total: number;
  place: string | null;
  question: string | null;
  hint: string | null;
  finder: string | null;
  players: Array<{ id: number; name: string }>;
}

export interface RoomSession {
  token: string;
  playerId?: number;
}

interface RoomResponse {
  room: RoomState;
}

type Action = "start" | "find" | "answer";

export class RoomService extends HttpService {
  async create() {
    const { data } = await this.axios.post<RoomResponse & RoomSession>("/rooms");
    return data;
  }

  async join(id: string, name: string) {
    const { data } = await this.axios.post<RoomResponse & RoomSession>("/rooms/" + id + "/join", { name });
    return data;
  }

  async state(id: string, token: string) {
    const { data } = await this.axios.get<RoomResponse>("/rooms/" + id, this.auth(token));
    return data.room;
  }

  async action(id: string, token: string, action: Action, body: object = {}) {
    const { data } = await this.axios.post<RoomResponse>("/rooms/" + id + "/" + action, body, this.auth(token));
    return data.room;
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
