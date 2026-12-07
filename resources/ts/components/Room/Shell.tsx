import React from "react";
import { Link } from "react-router-dom";

interface Props {
  children: React.ReactNode;
  player?: boolean;
  section?: string;
  home?: boolean;
}

export function Shell({ children, player = false, section, home = !player }: Props) {
  const brand = (
    <>
      <img className="room-brand-icon" src="/images/zitaquest-treasure-map.webp" width={44} height={44} alt="" />
      <img className="room-brand-title" src="/images/zitaquest-wordmark.svg" width={184} height={36} alt="ジタクエスト" />
    </>
  );

  return (
    <main className={"room-shell" + (player ? " room-shell-player" : "")}>
      <header className="room-header">
        {home
          ? <Link className="room-brand" to="/top">{brand}</Link>
          : <div className="room-brand">{brand}</div>}
        {section && <span>{section}</span>}
      </header>
      {children}
    </main>
  );
}
