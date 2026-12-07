import React from "react";
import { Shell } from "../Room/Shell";
import { LegacyTheme } from "../LegacyTheme";

import { Grid, Button, Snackbar } from "@material-ui/core";

import { QuestService, IQuest } from "../../service/Quest";
import { QuestionService, IQuestion } from "../../service/Question";
import { QuestDetailComponent } from "./Detail";

interface Props {
}

interface States {
  error: string;
  loading: boolean;
  failed: boolean;
  quests: IQuest[];
  questions: Record<string, IQuestion>;
}

export class QuestComponent extends React.Component<Props, States> {
  private questService: QuestService = new QuestService;

  private requested = false;
  state: States = { error: "", loading: true, failed: false, quests: [], questions: {} };

  componentDidMount() {
    this.requested = true;
    const questionService = new QuestionService();
    Promise.all([this.questService.list(), questionService.list()]).then(([quests, questions]) => {
      if (this.requested) {
        this.setState({ quests: quests.data, questions: questions.data, loading: false });
      }
    }).catch(() => {
      if (this.requested) this.setState({ error: "クエストの読み込みに失敗しました", loading: false, failed: true });
    });
  }

  componentWillUnmount() {
    this.requested = false;
  }

  private add() {
    const quest: IQuest = {} as IQuest;
    const quests = [ ...this.state.quests, quest ];

    this.setState({ quests });
  }

  private offError() {
    this.setState({ error: "" });
  }

  private save() {
    this.questService.save(this.state.quests).then(res => {
      if (this.requested) this.setState({ quests: res.data });
    }).catch(() => {
      if (this.requested) this.setState({ error: "保存に失敗しました" });
    });
  }

  render() {
    return (
      <LegacyTheme>
        <Shell>
          <h1>クエストを編集する</h1>
          {this.state.loading && <p role="status">クエストを読み込み中…</p>}

          {this.state.failed && <p role="alert">クエストと問題を読み込めませんでした。ページを再読み込みしてください。</p>}

          <Grid container direction="column" spacing={2}>
            {this.state.quests.map((quest, i) => (
              <QuestDetailComponent key={i} quest={quest} position={i + 1} questions={this.state.questions} />
            ))}
          </Grid>

          <Grid container spacing={2} className="room-editor-actions">
            <Grid item>
              <Button variant="contained" color="primary" className="room-secondary" disabled={this.state.loading || this.state.failed} onClick={this.add.bind(this)}>チェックポイントを追加</Button>
            </Grid>
            <Grid item>
              <Button variant="contained" color="primary" disabled={this.state.loading || this.state.failed} onClick={this.save.bind(this)}>保存</Button>
            </Grid>
          </Grid>

          <Snackbar
            anchorOrigin={{ vertical: "top", horizontal: "center" }}
            open={Boolean(this.state.error)}
            autoHideDuration={2000}
            onClose={this.offError.bind(this)}
            message={this.state.error}
          />
        </Shell>
      </LegacyTheme>
    );
  }
}
