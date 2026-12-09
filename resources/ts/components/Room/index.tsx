import React, { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { Link, useHistory, useParams } from "react-router-dom";
import QRCode from "qrcode.react";
import { RoomAction, RoomSession, RoomState, roomError } from "../../service/Room";
import { Battle } from "./Battle";
import { RoomIntro } from "./RoomIntro";
import { VictoryReveal, VICTORY_REVEAL_MS } from "./VictoryReveal";
import { Shell } from "./Shell";
import { CLEAR_DURATION, CLEAR_RESULT_DELAY, ExplorationStage, FOUND_DURATION } from "./ExplorationStage";
import { loadPatternImage } from "./imagePattern";
import { PatternMode, patternModeLabels, usePattern } from "./usePattern";
import { readQrPhoto } from "./readQr";
import { useCamera } from "./useCamera";
import { readHostSession, readSession, removeHostSession, roomService, saveHostSession, savedHostRooms, sessionKey, useRoom } from "./useRoom";

function Status({ connection }: { connection: string }) {
  return connection ? <p className="room-status" role="status">{connection}</p> : null;
}

function Progress({ room }: { room: RoomState }) {
  return <p className="room-tag">見つけた目印 {room.completed + Number(["found", "battling", "answering"].includes(room.phase))} / {room.total}</p>;
}

function useReveal(active: boolean, duration = 780) {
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
    const timer = window.setTimeout(() => setFinished(true), duration);
    return () => window.clearTimeout(timer);
  }, [active, duration]);

  return active && !finished && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function useClearPresentation(finished: boolean, cleared: boolean) {
  const active = finished && cleared;
  const celebrating = useReveal(active, CLEAR_DURATION);
  const showingIntro = useReveal(active, CLEAR_RESULT_DELAY);
  return { celebrating, showingIntro };
}

function ClearResult({ total, intro, animate }: { total: number; intro: boolean; animate: boolean }) {
  return (
    <div key={intro ? "clear-intro" : "clear-result"}
      className={"room-rune room-clear-result" + (animate && !intro ? " room-result-entrance" : "")} role="status">
      <span>{intro ? "最後のこたえ" : total + " / " + total + " の謎を解いた"}</span>
      <strong>{intro ? "正解！" : "ミッションクリア！"}</strong>
    </div>
  );
}

function Projection({ room, opening }: { room: RoomState; opening: boolean }) {
  if (room.phase === "waiting") return <div className="room-rune"><strong>開始を待っています</strong></div>;
  if (room.phase === "found") return (
    <div className="room-rune" role="status">
      <span>図柄を発見！</span>
      <strong>{opening ? "守護者が目を覚ます…" : "仲間が図柄を見つけるのを待とう"}</strong>
    </div>
  );
  if (room.phase === "searching") {
    return <div className="room-rune"><span>つぎの場所</span><strong>{room.place}</strong></div>;
  }

  return (
    <div className="room-rune" aria-live="polite">
      <span>{room.battle?.status === "won" ? "守護者を撃破！" : room.mode === "image" ? "図柄を発見！" : room.finder + " がQRを見つけた！"}</span>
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
  const [rooms] = useState(savedHostRooms);

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const { room, token } = await roomService.create();
      saveHostSession(room.id, { token, createdAt: Date.now() });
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
      {rooms.length > 0 && (
        <section className="room-panel room-history">
          <h2>作成したルーム</h2>
          <ul>
            {rooms.map(({ id, createdAt }) => (
              <li key={id}>
                <Link to={"/rooms/" + id + "/host"}>
                  <span className="room-history-label">
                    <strong>ルーム {id.slice(0, 8)}</strong>
                    {createdAt && <time dateTime={new Date(createdAt).toISOString()}>
                      {new Date(createdAt).toLocaleString("ja-JP", {
                        year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
                      })}
                    </time>}
                  </span>
                  <span className="room-history-chevron" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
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
  const [session] = useState(() => readHostSession(id));
  const { room, action, connection, reveal, victory, cleared } = useRoom(id, session);
  const finished = room?.phase === "finished";
  const { showingIntro } = useClearPresentation(finished, cleared);
  const opening = useReveal(Boolean(room?.phase === "answering" && reveal === room.completed));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const joinPath = "/rooms/" + id + "/join";
  const url = invitationUrl(joinPath);

  const [deleting, setDeleting] = useState(false);
  const history = useHistory();

  const send = async (kind: "start" | "skip-intro") => {
    setError("");
    setBusy(true);
    try {
      await action(kind);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!session || !window.confirm("ルームを削除しますか？ 参加者の記録も消え、元には戻せません。")) return;
    setError("");
    setDeleting(true);
    try {
      await roomService.remove(id, session.token);
    } catch (failure) {
      if (failure.response?.status !== 404) {
        setError(roomError(failure, "ルームを削除できませんでした。"));
        setDeleting(false);
        return;
      }
    }
    removeHostSession(id);
    history.replace("/rooms");
  };

  if (room?.phase === "intro" && room.intro) {
    return <RoomIntro timing={room.intro} busy={busy} error={error || connection} onSkip={() => send("skip-intro")} />;
  }

  return (
    <Shell section="ルーム管理">
      <h1>探検ルーム</h1>
      <Link to="/rooms">ルーム一覧へ戻る</Link>
      <Status connection={connection} />
      {!session && <p role="alert">このブラウザには管理用の情報がありません。</p>}
      {session && !room && !connection && <p role="status">ルームに接続中…</p>}
      {room && (
        <div className="room-dashboard">
          <section className="room-panel">
            {room.phase === "waiting" && (
              <>
                <h2>プレイヤーを招待</h2>
                <div className="room-qr" role="img" aria-label="ルーム参加用QRコード">
                  <QRCode value={url} size={168} includeMargin renderAs="svg" />
                </div>
                <a href={url} target="_blank" rel="noopener noreferrer">プレイヤー画面を開く ↗</a>
                <p className="room-help">スマホでQRを読み、名前を入力して参加します。</p>
              </>
            )}
            <div className="room-host-actions">
              {room.phase === "waiting" && (
                <button type="button" onClick={() => send("start")} disabled={busy || deleting || !room.players.length || Boolean(connection)}>
                  {busy ? "開始中…" : "ぼうけんを始める"}
                </button>
              )}
              <button type="button" className="room-delete-button" onClick={remove} disabled={busy || deleting || Boolean(connection)}>
                {deleting ? "削除中…" : "ルームを削除"}
              </button>
            </div>
            {error && <p role="alert" className="room-error">{error}</p>}
          </section>
          <section className="room-panel">
            <h2>プレイヤーの画面 <small>{room.players.length}人</small></h2>
            <Progress room={room} />
            {room.players.length ? (
              <div className="room-players">
                {room.players.map(player => {
                  const perspective: RoomState = room.mode === "image" && room.phase === "searching" && player.found
                    ? { ...room, phase: "found" }
                    : room;
                  return (
                    <article className="room-preview" key={player.id}>
                      <h3>{player.name}</h3>
                      {room.phase === "battling" && room.battle ? <Battle room={room} playerId={player.id} /> : (
                      <ExplorationStage mode={finished ? "clear" : stageMode(perspective.phase)} animate={finished ? cleared : opening}>
                        {finished
                          ? <ClearResult total={room.total} intro={showingIntro} animate={cleared} />
                          : <Projection room={perspective} opening={opening} />}
                      </ExplorationStage>
                      )}
                    </article>
                  );
                })}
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
  const { room, action, connection, reveal, victory, cleared, reportVisibility } = useRoom(id, session);
  const victoryCard = useRef<HTMLDivElement>(null);
  const [name, setName] = useState("");
  const [answer, setAnswer] = useState("");
  const [hint, setHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; version?: number }>();
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [patternMode, setPatternMode] = useState<PatternMode>("standard");
  const capture = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const sending = useRef(false);
  const imageCheckpoint = room?.mode === "image";
  const opening = useReveal(Boolean(room && ["found", "battling", "answering"].includes(room.phase)
    && reveal === room.completed), imageCheckpoint ? FOUND_DURATION : undefined);
  const finished = room?.phase === "finished";
  const { celebrating, showingIntro } = useClearPresentation(finished, cleared);

  const send = async (kind: RoomAction, payload: object) => {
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

  const isImage = room?.mode === "image";
  const searching = room?.phase === "searching";
  const battling = room?.phase === "battling" && Boolean(room.battle);
  const pattern = usePattern(id, session?.token, room?.completed ?? 0,
    isImage && (searching || room?.phase === "found" || battling), patternMode);
  const target = pattern.current;
  const targetReady = !isImage || Boolean(target?.match);
  const camera = useCamera(
    searching || room?.phase === "found" || room?.phase === "battling" || room?.phase === "answering" || celebrating,
    searching && targetReady,
    async code => {
      if (room?.phase !== "searching") return;
      if (isImage) await send("image-found", { checkpoint: room.completed });
      else await send("find", { code });
    },
    isImage ? target?.scan : undefined,
  );

  useEffect(() => {
    const locate = target?.locate;
    if ((!battling && room?.phase !== "found") || !camera.live || !locate) return;
    let stopped = false;
    let timer: number;
    const update = async () => {
      if (camera.video.current) await locate(camera.video.current);
      if (!stopped) timer = window.setTimeout(update, 270);
    };
    update();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [battling, room?.phase, camera.live, camera.video, target?.locate]);

  const battleAnchor = pattern.anchor;
  const guardianVisible = Boolean(battling && !opening && camera.live && battleAnchor
    && battleAnchor.x >= 0 && battleAnchor.x <= 1 && battleAnchor.y >= 0 && battleAnchor.y <= 1);
  useEffect(() => {
    reportVisibility(isImage && battling ? guardianVisible : undefined);
  }, [isImage, battling, guardianVisible, reportVisibility]);

  const scanPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || room?.phase !== "searching") return;
    setError(undefined);
    setReadingPhoto(true);
    try {
      if (isImage) {
        const image = await loadPatternImage(file);
        if (await target?.match?.(image, image.naturalWidth, image.naturalHeight)) {
          await send("image-found", { checkpoint: room.completed });
        } else {
          setError({ message: "図柄を確認できませんでした。全体がはっきり写るように撮り直してください。", version: room.version });
        }
      } else {
        const code = await readQrPhoto(file);
        if (code) await send("find", { code });
        else setError({ message: "写真からQRを読み取れませんでした。QR全体が写るように撮り直してください。", version: room.version });
      }
    } catch {
      setError({ message: "写真を開けませんでした。別の写真を選ぶか、撮り直してください。", version: room.version });
    } finally {
      setReadingPhoto(false);
    }
  };

  const selectPhoto = (input: React.RefObject<HTMLInputElement>) => {
    menu.current?.removeAttribute("open");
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
      setError({ message: failure.response?.status === 404
        ? "このルームは削除されたか、存在しません。"
        : roomError(failure, "ルームに参加できませんでした。") });
    } finally {
      setBusy(false);
    }
  };

  const showCamera = camera.live || camera.opening || camera.needsPlayback;
  const message = error?.version === room?.version ? error?.message : undefined;
  const answering = room?.phase === "answering";
  const showVictory = Boolean(answering && room && victory === room.completed);
  const victoryOpening = useReveal(showVictory, VICTORY_REVEAL_MS);
  const stage = finished ? "clear"
    : opening && imageCheckpoint && !showVictory ? "found"
    : answering && imageCheckpoint ? "idle" : room ? stageMode(room.phase) : "idle";

  if (!session) return (
    <Shell player section="プレイヤー">
      <section className="room-panel">
        <h1>探索に参加</h1>
        <p>みんなに表示する名前を入れてね。</p>
        <form onSubmit={join}>
          <label htmlFor="room-name">なまえ</label>
          <input id="room-name" value={name} onChange={event => setName(event.target.value)} autoComplete="off" maxLength={30} required />
          <button disabled={busy || !name.trim()}>{busy ? "参加中…" : "探検へすすむ"}</button>
        </form>
        {message && <p className="room-error" role="alert">{message}</p>}
      </section>
    </Shell>
  );

  if (room?.phase === "intro" && room.intro) {
    return <RoomIntro timing={room.intro} busy={busy} error={message || connection} onSkip={() => send("skip-intro", {})} />;
  }

  return (
    <main className="room-shell room-player-view" aria-label="プレイヤーの探索画面">
      <ExplorationStage mode={stage} animate={finished ? cleared : opening} camera={showCamera} video={camera.video}>
        {null}
      </ExplorationStage>
      <div className="room-player-toolbar">
        {room && <Progress room={room} />}
        {room && (searching || ((answering || battling) && (camera.available || room.hint))) && (
          <details ref={menu} className="room-player-menu" onKeyDown={event => {
            if (event.key === "Escape") {
              menu.current?.removeAttribute("open");
              menu.current?.querySelector("summary")?.focus();
            }
          }}>
            <summary><span className="room-menu-icon" aria-hidden="true" />操作</summary>
            <div className="room-player-menu-actions">
              {camera.live && (
                <button type="button" className="room-secondary" onClick={() => {
                  camera.close();
                  menu.current?.removeAttribute("open");
                  menu.current?.querySelector("summary")?.focus();
                }}>カメラを止める</button>
              )}
              {searching && (
                <>
                  {isImage && (["standard", "color"] as const).map(mode => (
                    <button key={mode} type="button" className="room-secondary room-pattern-option"
                      aria-pressed={patternMode === mode} disabled={busy || readingPhoto}
                      onClick={() => {
                        setPatternMode(mode);
                        setError(undefined);
                        menu.current?.removeAttribute("open");
                        menu.current?.querySelector("summary")?.focus();
                      }}>{patternModeLabels[mode]}</button>
                  ))}
                  <button type="button" className="room-secondary" onClick={() => selectPhoto(capture)} disabled={!targetReady || busy || readingPhoto}>
                    {isImage ? "図柄を撮影して読む" : "QRを撮影して読む"}
                  </button>
                  <button type="button" className="room-secondary" onClick={() => selectPhoto(gallery)} disabled={!targetReady || busy || readingPhoto}>写真を選ぶ</button>
                </>
              )}
              {answering && room.hint && (
                <button type="button" className="room-secondary" aria-expanded={hint} onClick={() => {
                  setHint(!hint);
                  menu.current?.removeAttribute("open");
                  menu.current?.querySelector("summary")?.focus();
                }}>{hint ? "ヒントをとじる" : "ヒントをみる"}</button>
              )}
              {(answering || battling) && camera.available && !camera.live && (
                <button type="button" className="room-secondary" disabled={camera.opening}
                  onClick={camera.needsPlayback ? camera.resume : camera.open}>
                  {camera.opening ? "カメラを準備中…" : camera.needsPlayback ? "映像を表示する" : "カメラをひらく"}
                </button>
              )}
            </div>
          </details>
        )}
      </div>
      {battling && room && !opening && <Battle key={room.completed + "-" + room.battle?.attempt}
        room={room} playerId={session.playerId} anchor={pattern.anchor} cameraLive={camera.live}
        disabled={busy || Boolean(connection)} onMove={payload => send("battle", payload)} />}
      {victoryOpening && <VictoryReveal anchor={camera.live ? pattern.anchor : null} card={victoryCard} />}
      <div className="room-player-overlay">
        <Status connection={connection} />
        {!room && !connection && <p role="status">ルームに接続中…</p>}
        {battling && opening && <p role="status">守護者が現れた！</p>}
        {battling && !opening && !camera.live && camera.available && (
          <button type="button" onClick={camera.needsPlayback ? camera.resume : camera.open} disabled={camera.opening}>
            {camera.needsPlayback ? "映像を表示する" : "カメラをひらく"}
          </button>
        )}
        {room && !finished && !battling && (
          <div ref={victoryCard} className={showVictory ? "room-victory-card" : undefined}>
            <Projection room={room} opening={opening && !showVictory} />
          </div>
        )}
        {finished && room && <ClearResult total={room.total} intro={showingIntro} animate={cleared} />}
        {room?.phase === "waiting" && <p>参加者 {room.players.length}人。管理者の開始を待ってね。</p>}
        {searching && room && (
          <>
            {isImage && room.finder && <p role="status">{room.finder} が図柄を見つけたよ！ 自分のカメラでも見つけよう。</p>}
            {isImage && <p>読み取り方式：{patternModeLabels[patternMode]}</p>}
            {!targetReady && (target?.failed
              ? <button type="button" onClick={pattern.retry}>MindARの準備をやり直す</button>
              : <p role="status">MindARを準備中…</p>)}
            {camera.available && !camera.live && (
              <button type="button" onClick={camera.needsPlayback ? camera.resume : camera.open} disabled={!targetReady || camera.opening || readingPhoto}>
                {camera.opening ? "カメラを準備中…" : camera.needsPlayback ? "映像を表示する" : "カメラをひらく"}
              </button>
            )}
            {!camera.available && <p>右上の「操作」から写真を撮影するか選んでね。</p>}
            {readingPhoto && <p role="status">写真を確認しています…</p>}
            {camera.live && <p role="status">{busy ? "確認中…" : isImage ? "図柄全体をカメラに映してね。" : "QRを読み取り枠に入れてね。"}</p>}
            {camera.error && <p className="room-error" role="alert">{camera.error}</p>}
          </>
        )}
        {answering && room && (!opening || showVictory) && (
          <form className={"room-answer" + (showVictory ? " room-victory-answer" : "")} onSubmit={event => { event.preventDefault(); if (!victoryOpening && room.canAnswer) send("answer", { answer }); }}>
            <label htmlFor="room-answer">こたえ</label>
            <div className="room-player-answer-fields">
              <input id="room-answer" disabled={victoryOpening} value={answer} onChange={event => setAnswer(event.target.value)} autoComplete="off" maxLength={255} required />
              <button disabled={victoryOpening || !room.canAnswer || busy || !answer.trim() || Boolean(connection)}>{busy ? "確認中…" : "こたえる"}</button>
            </div>
            {isImage && !room.canAnswer && (
              <p role="status">全員が見つけたら回答できます（{room.players.filter(member => member.found).length} / {room.players.length}人）。</p>
            )}
            {hint && room.hint && <p>{room.hint}</p>}
          </form>
        )}
        {message && <p className="room-error" role="alert">{message}</p>}
      </div>
      <input ref={capture} type="file" accept="image/*" capture="environment" onChange={scanPhoto} hidden />
      <input ref={gallery} type="file" accept="image/*" onChange={scanPhoto} hidden />
    </main>
  );
}

export function RoomPlayer() {
  const { id } = useParams<{ id: string }>();
  return <PlayerRoom key={id} id={id} />;
}
