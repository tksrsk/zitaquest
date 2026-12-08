import React, { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { useHistory, useParams } from "react-router-dom";
import QRCode from "qrcode.react";
import { RoomSession, RoomState, roomError } from "../../service/Room";
import { Shell } from "./Shell";
import { ExplorationStage } from "./ExplorationStage";
import { readQrPhoto } from "./readQr";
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

function invitationUrl(path: string) {
  let origin = window.location.origin;
  const configured = document.querySelector<HTMLMetaElement>('meta[name="zitaquest-join-origin"]')?.content;
  const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  if (isLoopback && configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "https:" || url.protocol === "http:") origin = url.origin;
    } catch {
      // The browser origin is usable when no valid override is configured.
    }
  }
  const invite = new URL(window.location.pathname, origin);
  invite.hash = path;
  return invite.href;
}

function Host({ id }: { id: string }) {
  const [session] = useState(() => readSession(sessionKey(id, "host")));
  const { room, action, connection, reveal } = useRoom(id, session);
  const opening = useReveal(Boolean(room && reveal === room.version));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const joinPath = "/rooms/" + id + "/join";
  const url = invitationUrl(joinPath);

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
  const [readingPhoto, setReadingPhoto] = useState(false);
  const capture = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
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
    room?.phase === "searching" || room?.phase === "answering",
    room?.phase === "searching",
    async code => {
      if (room?.phase === "searching") await send("find", { code });
    },
  );

  const scanPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || room?.phase !== "searching") return;
    setError(undefined);
    setReadingPhoto(true);
    try {
      const code = await readQrPhoto(file);
      if (code) {
        await send("find", { code });
      } else {
        setError({ message: "写真からQRを読み取れませんでした。QR全体が写るように撮り直してください。", version: room.version });
      }
    } catch {
      setError({ message: "写真を開けませんでした。別の写真を選ぶか、撮り直してください。", version: room.version });
    } finally {
      setReadingPhoto(false);
    }
  };

  const selectPhoto = (input: React.RefObject<HTMLInputElement>) => {
    camera.close();
    input.current?.click();
  };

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

  const showCamera = camera.live || camera.opening || camera.needsPlayback;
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
              <ExplorationStage mode={stageMode(room.phase)} animate={opening} camera={showCamera} video={camera.video}>
                <Projection room={room} opening={opening} />
              </ExplorationStage>
              {room.phase === "waiting" && <p>参加者 {room.players.length}人。管理者の開始を待ってね。</p>}
              {room.phase === "searching" && (
                <div className="room-scan-controls">
                  <div className="room-scan-actions">
                    {camera.available && !camera.live && (
                      <button type="button" onClick={camera.needsPlayback ? camera.resume : camera.open} disabled={camera.opening || readingPhoto}>
                        {camera.opening ? "カメラを準備中…" : camera.needsPlayback ? "映像を表示する" : "カメラをひらく"}
                      </button>
                    )}
                    {!camera.live && (
                      <>
                        <button type="button" className={camera.available ? "room-secondary" : undefined} onClick={() => selectPhoto(capture)} disabled={busy || readingPhoto}>QRを撮影して読む</button>
                        <button type="button" className="room-secondary" onClick={() => selectPhoto(gallery)} disabled={busy || readingPhoto}>写真を選ぶ</button>
                      </>
                    )}
                  </div>
                  <input ref={capture} type="file" accept="image/*" capture="environment" onChange={scanPhoto} hidden />
                  <input ref={gallery} type="file" accept="image/*" onChange={scanPhoto} hidden />
                  {readingPhoto && <p role="status">写真のQRを確認しています…</p>}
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
