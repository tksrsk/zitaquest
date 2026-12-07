import { useCallback, useEffect, useRef, useState } from "react";
import { RoomService, RoomSession, RoomState, roomError } from "../../service/Room";

export const roomService = new RoomService();

export function sessionKey(room: string, role: "host" | "player") {
  return "zitaquest:" + role + ":" + room;
}

export function readSession(key: string): RoomSession | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}

export function useRoom(roomId: string, session: RoomSession | null) {
  const [room, setRoom] = useState<RoomState | null>(null);
  const [connection, setConnection] = useState("");
  const [reveal, setReveal] = useState<number | null>(null);
  const previous = useRef<RoomState | null>(null);
  const connected = useRef(false);

  const apply = useCallback((next: RoomState) => {
    const current = previous.current;
    if (current && current.version >= next.version) return;

    if (connected.current && current?.phase === "searching" && next.phase === "answering"
      && next.version === current.version + 1) {
      setReveal(next.version);
    }

    previous.current = next;
    setRoom(next);
  }, []);

  useEffect(() => {
    if (!session) return;

    let stopped = false;
    let timer: number;
    const poll = async () => {
      try {
        const next = await roomService.state(roomId, session.token);
        if (stopped) return;
        apply(next);
        connected.current = true;
        setConnection("");
      } catch (error) {
        if (stopped) return;
        connected.current = false;
        if ([403, 404].includes(error.response?.status)) {
          setConnection("ルームに接続できません。参加リンクを確認してください。");
          return;
        }
        setConnection("接続が切れました。再接続しています…");
      }
      if (!stopped) timer = window.setTimeout(poll, 1000);
    };

    poll();
    return () => {
      stopped = true;
      connected.current = false;
      window.clearTimeout(timer);
    };
  }, [roomId, session, apply]);

  const action = async (kind: "start" | "find" | "answer", payload: object = {}) => {
    if (!session || !room) return;
    try {
      const next = await roomService.action(roomId, session.token, kind, { ...payload, version: room.version });
      apply(next);
    } catch (error) {
      const next = error.response?.status === 409 && error.response.data?.room;
      if (next) {
        apply(next);
        return;
      }
      throw new Error(roomError(error, "通信に失敗しました。もう一度お試しください。"));
    }
  };

  return { room, connection, reveal, action };
}
