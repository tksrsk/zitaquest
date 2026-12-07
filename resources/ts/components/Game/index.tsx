import React from "react";

import { Shell } from "../Room/Shell";
import { LegacyTheme } from "../LegacyTheme";

import { GameService, IGame } from "../../service/Game";
import { GameStartComponent } from "./Start";
import { GameAnswerComponent } from "./Answer";
import { GameFindComponent } from "./Find";

interface Props {
}

interface States {
  game?: IGame;
}

export class GameComponent extends React.Component<Props, States> {
  private gameService: GameService = new GameService;

  constructor(props: Props) {
    super(props);

    this.state = {};
    this.gameService.index().then(res => {
      this.setState({ game: res.data });
    });
  }

  private refresh(game: IGame) {
    this.setState({ game });
  }

  private renderComponent(game: IGame) {
    if (game.active?.state === 0) {
      return <GameAnswerComponent record={game.active} refresh={this.refresh.bind(this)} />;
    } else if (game.active?.state === 1) {
      return <GameFindComponent record={game.active} refresh={this.refresh.bind(this)} />;
    } else {
      return <GameStartComponent game={game} refresh={this.refresh.bind(this)} />;
    }
  }

  render() {
    return (
      <LegacyTheme>
        <Shell player home section="ひとりで探検">
          <h1>おうち探検</h1>
          {this.state.game
            ? <section className="room-panel room-solo">{this.renderComponent(this.state.game)}</section>
            : <p role="status">ゲームを読み込み中…</p>}
        </Shell>
      </LegacyTheme>
    );
  }
}
