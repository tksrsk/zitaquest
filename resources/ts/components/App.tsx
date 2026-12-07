import React from "react";
import {
  HashRouter as Router,
  Switch,
  Route,
  Redirect
} from "react-router-dom";

import { TopComponent } from "./Top";
import { QuestionComponent } from "./Question";
import { QuestComponent } from "./Quest";
import { GameComponent } from "./Game";
import { RoomHost, RoomHostEntry, RoomPlayer } from "./Room";

export const AppComponent = () => (
  <Router>
    <Switch>
      <Redirect exact from="/" to="/top" />
      <Route path="/top">
        <TopComponent />
      </Route>

      <Route path="/question">
        <QuestionComponent />
      </Route>

      <Route path="/quest">
        <QuestComponent />
      </Route>

      <Route exact path="/rooms" component={RoomHostEntry} />
      <Route exact path="/rooms/:id/host" component={RoomHost} />
      <Route exact path="/rooms/:id/join" component={RoomPlayer} />

      <Route path="/game">
        <GameComponent />
      </Route>
    </Switch>
  </Router>
)
