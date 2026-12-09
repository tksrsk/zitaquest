import { useCallback, useEffect, useRef, useState } from "react";
import { RoomAction, RoomService, RoomSession, RoomState, roomError } from "../../service/Room";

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

const hostKeyPrefix = sessionKey("", "host");

type SavedHost = RoomSession & { createdAt?: number };

function readSavedHost(storage: Storage, key: string): SavedHost | null {
  try {
    const saved = JSON.parse(storage.getItem(key) || "null");
    if (typeof saved?.token === "string" && saved.token) return saved;
  } catch {
    // Ignore an unreadable saved session.
  }
  return null;
}

export function saveHostSession(id: string, session: SavedHost) {
  const key = sessionKey(id, "host");
  const value = JSON.stringify(session);
  try {
    localStorage.setItem(key, value);
  } catch {
    sessionStorage.setItem(key, value);
  }
}

export function removeHostSession(id: string) {
  const key = sessionKey(id, "host");
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      window[name].removeItem(key);
    } catch {
      // A disabled storage must not prevent removing the other copy.
    }
  }
}

export function readHostSession(id: string): SavedHost | null {
  const key = sessionKey(id, "host");
  try {
    const saved = readSavedHost(localStorage, key);
    if (saved) return saved;
  } catch {
    // The current tab may still have its session when local storage is disabled.
  }
  const session = readSession(key) as SavedHost | null;
  if (session?.token) {
    try {
      saveHostSession(id, session);
    } catch {
      // Keep using the existing tab session if it cannot be copied.
    }
  }
  return session;
}

export function savedHostRooms() {
  const ids = new Set<string>();
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      const storage = window[name];
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (key?.startsWith(hostKeyPrefix)) ids.add(key.slice(hostKeyPrefix.length));
      }
    } catch {
      // Storage may be unavailable in this browser.
    }
  }
  const rooms: { id: string; createdAt?: number }[] = [];
  ids.forEach(id => {
    const session = readHostSession(id);
    if (session) rooms.push({ id, createdAt: session.createdAt });
  });
  return rooms.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

export function useRoom(roomId: string, session: RoomSession | null) {
  const [room, setRoom] = useState<RoomState | null>(null);
  const [connection, setConnection] = useState("");
  const [cleared, setCleared] = useState(false);
  const [victory, setVictory] = useState<number | null>(null);
  const [reveal, setReveal] = useState<number | null>(null);
  const previous = useRef<RoomState | null>(null);
  const connected = useRef(false);
  const visibility = useRef<boolean>();
  const refresh = useRef<() => void>();
  const reportVisibility = useCallback((visible: boolean | undefined) => {
    if (visibility.current === visible) return;
    visibility.current = visible;
    refresh.current?.();
  }, []);

  const apply = useCallback((next: RoomState) => {
    const current = previous.current;
    if (current && current.version >= next.version) return;

    if (connected.current && current?.phase === "searching" && ["found", "battling", "answering"].includes(next.phase)
      && current.completed === next.completed) {
      setReveal(next.completed);
    }

    if (current && current.phase !== "answering" && next.phase === "answering"
      && current.completed === next.completed && next.battle?.status === "won") {
      setVictory(next.completed);
    }

    if (current && current.phase !== "finished" && next.phase === "finished") {
      setCleared(true);
    }

    previous.current = next;
    setRoom(next);
  }, []);

  useEffect(() => {
    if (!session) return;

    let stopped = false;
    let timer: number;
    let polling = false;
    let pending = false;
    const poll = async () => {
      polling = true;
      try {
        const next = await roomService.state(roomId, session.token, document.hidden && visibility.current !== undefined ? false : visibility.current);
        if (stopped) return;
        apply(next);
        connected.current = true;
        setConnection("");
      } catch (error) {
        if (stopped) return;
        connected.current = false;
        if (error.response?.status === 404) {
          setRoom(null);
          setConnection("このルームは削除されたか、存在しません。");
          return;
        }
        if (error.response?.status === 403) {
          setConnection("ルームに接続できません。参加リンクを確認してください。");
          return;
        }
        setConnection("接続が切れました。再接続しています…");
      }
      polling = false;
      if (!stopped) {
        const phase = previous.current?.phase;
        const interval = phase === "intro" ? 400
          : phase === "battling" && visibility.current === true && !document.hidden ? 250 : 1000;
        timer = window.setTimeout(poll, pending ? 0 : interval);
        pending = false;
      }
    };

    const requestPoll = () => {
      if (polling) {
        pending = true;
      } else {
        window.clearTimeout(timer);
        poll();
      }
    };
    refresh.current = requestPoll;
    document.addEventListener("visibilitychange", requestPoll);
    poll();
    return () => {
      refresh.current = undefined;
      document.removeEventListener("visibilitychange", requestPoll);
      stopped = true;
      connected.current = false;
      window.clearTimeout(timer);
    };
  }, [roomId, session, apply]);

  const action = async (kind: RoomAction, payload: object = {}) => {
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

  return { room, connection, reveal, victory, cleared, action, reportVisibility };
}
