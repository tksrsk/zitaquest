import React, { FormEvent, useEffect, useRef, useState } from "react";
import { useHistory, useParams } from "react-router-dom";
import QRCode from "qrcode.react";
import { RoomSession, RoomState, roomError } from "../../service/Room";
import { Shell } from "./Shell";
import { ExplorationStage } from "./ExplorationStage";
import { useCamera } from "./useCamera";
import { readSession, roomService, sessionKey, useRoom } from "./useRoom";

function Status({ connection }: { connection: string }) {
  return connection ? <p className="room-status" role="status">{connection}</p> : null;
}

function Progress({ room }: { room: RoomState }) {
  return <p className="room-tag">見つけたQR {room.completed + Number(room.phase === "answering")} / {room.total}</p>;
}

function useReveal(active: boolean) {
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    if (!active) {
      setFinished(false);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setFinished(true);
      return;
    }
    const timer = window.setTimeout(() => setFinished(true), 780);
    return () => window.clearTimeout(timer);
  }, [active]);

  return active && !finished;
}

function Projection({ room, opening }: { room: RoomState; opening: boolean }) {
  if (room.phase === "waiting") return <div className="room-rune"><strong>開始を待っています</strong></div>;
  if (room.phase === "finished") return <div className="room-rune"><strong>🎉 ぼうけんクリア！</strong></div>;
  if (room.phase === "searching") {
    return <div className="room-rune"><span>つぎの場所</span><strong>{room.place}</strong></div>;
  }

  return (
    <div className="room-rune" aria-live="polite">
      <span>{room.finder} がQRを見つけた！</span>
      <strong>{opening ? "謎がひらく…" : room.question}</strong>
    </div>
  );
}

function stageMode(phase: RoomState["phase"]) {
  if (phase === "searching") return "search";
  if (phase === "answering") return "gate";
  return "idle";
}

export function RoomHostEntry() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const history = useHistory();

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const { room, token } = await roomService.create();
      sessionStorage.setItem(sessionKey(room.id, "host"), JSON.stringify({ token }));
      history.push("/rooms/" + room.id + "/host");
    } catch (failure) {
      setError(roomError(failure, "ルームを作成できませんでした。"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell section="ルーム管理">
      <h1>探検ルーム</h1>
      <p>参加用QRを共有して、みんなでおうちを探検しよう。</p>
      <button type="button" disabled={busy} onClick={create}>{busy ? "作成中…" : "ルームを作る"}</button>
      {error && <p role="alert" className="room-error">{error}</p>}
    </Shell>
  );
}

function Host({ id }: { id: string }) {
  const [session] = useState(() => readSession(sessionKey(id, "host")));
  const { room, action, connection, reveal } = useRoom(id, session);
  const opening = useReveal(Boolean(room && reveal === room.version));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const joinPath = "/rooms/" + id + "/join";
  const url = window.location.origin + window.location.pathname + "#" + joinPath;

  const start = async () => {
    setError("");
    setBusy(true);
    try {
      await action("start");
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell section="ルーム管理">
      <h1>探検ルーム</h1>
      <Status connection={connection} />
      {!session && <p role="alert">このブラウザには管理用の情報がありません。</p>}
      {session && !room && !connection && <p role="status">ルームに接続中…</p>}
      {room && (
        <div className="room-dashboard">
          <section className="room-panel">
            <h2>プレイヤーを招待</h2>
            <div className="room-qr" role="img" aria-label="ルーム参加用QRコード">
              <QRCode value={url} size={168} includeMargin renderAs="svg" />
            </div>
            <a href={url} target="_blank" rel="noopener noreferrer">プレイヤー画面を開く ↗</a>
            <p className="room-help">スマホでQRを読み、名前を入力して参加します。</p>
            {room.phase === "waiting" && (
              <button type="button" onClick={start} disabled={busy || !room.players.length || Boolean(connection)}>
                {busy ? "開始中…" : "ぼうけんを始める"}
              </button>
            )}
            {error && <p role="alert" className="room-error">{error}</p>}
          </section>
          <section className="room-panel">
            <h2>プレイヤーの画面 <small>{room.players.length}人</small></h2>
            <Progress room={room} />
            {room.players.length ? (
              <div className="room-players">
                {room.players.map(player => (
                  <article className="room-preview" key={player.id}>
                    <h3>{player.name}</h3>
                    <ExplorationStage mode={stageMode(room.phase)} animate={opening}>
                      <Projection room={room} opening={opening} />
                    </ExplorationStage>
                  </article>
                ))}
              </div>
            ) : <p>まだ参加者がいません。</p>}
          </section>
        </div>
      )}
    </Shell>
  );
}

export function RoomHost() {
  const { id } = useParams<{ id: string }>();
  return <Host key={id} id={id} />;
}

function PlayerRoom({ id }: { id: string }) {
  const key = sessionKey(id, "player");
  const [session, setSession] = useState<RoomSession | null>(() => readSession(key));
  const { room, action, connection, reveal } = useRoom(id, session);
  const [name, setName] = useState("");
  const [answer, setAnswer] = useState("");
  const [hint, setHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; version?: number }>();
  const sending = useRef(false);
  const opening = useReveal(Boolean(room && reveal === room.version));

  const send = async (kind: "find" | "answer", payload: object) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await action(kind, payload);
    } catch (failure) {
      setError({ message: failure.message, version: room?.version });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const camera = useCamera(
    room?.phase === "searching" || opening,
    async code => {
      if (room?.phase === "searching") await send("find", { code });
    },
  );

  useEffect(() => {
    setAnswer("");
    setHint(false);
  }, [room?.completed]);

  const join = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      const { token, playerId } = await roomService.join(id, name.trim());
      const joined = { token, playerId };
      sessionStorage.setItem(key, JSON.stringify(joined));
      setSession(joined);
    } catch (failure) {
      setError({ message: roomError(failure, "ルームに参加できませんでした。") });
    } finally {
      setBusy(false);
    }
  };

  const player = room?.players.find(member => member.id === session?.playerId);
  const message = error?.version === room?.version ? error?.message : undefined;

  return (
    <Shell player section="プレイヤー">
      {!session ? (
        <section className="room-panel">
          <h1>探索に参加</h1>
          <p>みんなに表示する名前を入れてね。</p>
          <form onSubmit={join}>
            <label htmlFor="room-name">なまえ</label>
            <input id="room-name" value={name} onChange={event => setName(event.target.value)} autoComplete="off" maxLength={30} required />
            <button disabled={busy || !name.trim()}>{busy ? "参加中…" : "探検へすすむ →"}</button>
          </form>
        </section>
      ) : (
        <>
          <h1>{room?.phase === "finished" ? "ミッションクリア" : "おうち探検"}</h1>
          <Status connection={connection} />
          {!room && !connection && <p role="status">ルームに接続中…</p>}
          {room && (
            <>
              {player && <p>{player.name} の探索</p>}
              <Progress room={room} />
              <ExplorationStage mode={stageMode(room.phase)} animate={opening} camera={camera.live} video={camera.video}>
                <Projection room={room} opening={opening} />
              </ExplorationStage>
              {room.phase === "waiting" && <p>参加者 {room.players.length}人。管理者の開始を待ってね。</p>}
              {room.phase === "searching" && (
                <div className="room-scan-controls">
                  {!camera.live && <button type="button" onClick={camera.open} disabled={camera.opening}>{camera.opening ? "カメラを準備中…" : "カメラをひらく"}</button>}
                  {camera.live && <p role="status">{busy ? "QRを確認中…" : "QRを読み取り枠に入れてね。"}</p>}
                  {camera.error && <p className="room-error" role="alert">{camera.error}</p>}
                </div>
              )}
              {room.phase === "answering" && !opening && (
                <form className="room-answer" onSubmit={event => { event.preventDefault(); send("answer", { answer }); }}>
                  <label htmlFor="room-answer">こたえ</label>
                  <input id="room-answer" value={answer} onChange={event => setAnswer(event.target.value)} autoComplete="off" maxLength={255} required />
                  <button disabled={busy || !answer.trim() || Boolean(connection)}>{busy ? "回答を確認中…" : "こたえる →"}</button>
                  {room.hint && <button type="button" className="room-secondary" aria-expanded={hint} onClick={() => setHint(!hint)}>{hint ? "ヒントをとじる" : "ヒントをみる"}</button>}
                  {hint && <p>{room.hint}</p>}
                </form>
              )}
              {room.phase === "finished" && <p>ぜんぶの謎をといたね！</p>}
            </>
          )}
        </>
      )}
      {message && <p className="room-error" role="alert">{message}</p>}
    </Shell>
  );
}

export function RoomPlayer() {
  const { id } = useParams<{ id: string }>();
  return <PlayerRoom key={id} id={id} />;
}
