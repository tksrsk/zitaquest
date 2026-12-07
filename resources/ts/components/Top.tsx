import React from "react";
import { Link } from "react-router-dom";
import { Shell } from "./Room/Shell";

export function TopComponent() {
  return (
    <Shell home={false}>
      <section className="room-home-hero room-panel">
        <div className="room-home-intro">
          <h1>おうち探検</h1>
          <p>QRを見つけて、おうちの謎をとこう。</p>
          <Link className="room-link-button" to="/rooms">
            <span className="material-icons" aria-hidden="true">explore</span>
            探検する
          </Link>
        </div>
        <img
          className="room-home-map"
          src="/images/zitaquest-treasure-map.webp"
          width={640}
          height={640}
          alt="真上から見た家の宝の地図。玄関は左下、宝箱は右上の部屋にある。"
        />
      </section>
      <nav className="room-home-nav" aria-label="ジタクエストのメニュー">
        <Link className="room-panel" to="/question">
          <span className="material-icons" aria-hidden="true">edit</span>
          問題を作る
        </Link>
        <Link className="room-panel" to="/quest">
          <span className="material-icons" aria-hidden="true">map</span>
          クエストを編集する
        </Link>
      </nav>
    </Shell>
  );
}
