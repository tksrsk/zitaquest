import React from "react";
import { Shell } from "../Room/Shell";
import { LegacyTheme } from "../LegacyTheme";

import { Button, Snackbar } from "@material-ui/core";

import { QuestService, IQuest } from "../../service/Quest";
import { QuestionService, IQuestion } from "../../service/Question";
import { QuestDetailComponent } from "./Detail";

interface Props {
}

interface States {
  error: string;
  loading: boolean;
  failed: boolean;
  busy: boolean;
  quests: IQuest[];
  questions: Record<string, IQuestion>;
}

export class QuestComponent extends React.Component<Props, States> {
  private questService: QuestService = new QuestService;

  private requested = false;
  private draftKeys = new WeakMap<IQuest, number>();
  private nextDraft = 0;
  state: States = { error: "", loading: true, failed: false, busy: false, quests: [], questions: {} };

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
    this.draftKeys.set(quest, this.nextDraft++);
    const quests = [ ...this.state.quests, quest ];

    this.setState({ quests });
  }

  private offError() {
    this.setState({ error: "" });
  }

  private async remove(quest: IQuest) {
    if (this.state.busy) return;
    const message = quest.id ? "このチェックポイントを削除しますか？ 削除はすぐに反映されます。" : "このチェックポイントを削除しますか？";
    if (!window.confirm(message)) return;
    this.setState({ busy: true, error: "" });
    try {
      if (quest.id) await this.questService.remove(quest.id);
    } catch (failure) {
      if (failure.response?.status !== 404) {
        if (this.requested) this.setState({
          busy: false,
          error: failure.response?.status === 409 ? failure.response.data.message : "削除に失敗しました",
        });
        return;
      }
    }
    if (this.requested) this.setState(({ quests }) => ({ busy: false, quests: quests.filter(item => item !== quest) }));
  }

  private async save() {
    if (this.state.busy) return;
    this.setState({ busy: true, error: "" });
    try {
      const { data } = await this.questService.save(this.state.quests);
      if (this.requested) this.setState({ quests: data, busy: false });
    } catch {
      if (this.requested) this.setState({ error: "保存に失敗しました", busy: false });
    }
  }

  render() {
    return (
      <LegacyTheme>
        <Shell>
          <h1>クエストを編集する</h1>
          {this.state.loading && <p role="status">クエストを読み込み中…</p>}

          {this.state.failed && <p role="alert">クエストと問題を読み込めませんでした。ページを再読み込みしてください。</p>}

          <div className="room-editor-list">
            {this.state.quests.map((quest, i) => (
              <QuestDetailComponent key={quest.id ? "quest-" + quest.id : "draft-" + this.draftKeys.get(quest)}
                quest={quest} position={i + 1} questions={this.state.questions}
                busy={this.state.busy} onRemove={() => this.remove(quest)} />
            ))}
          </div>

          <div className="room-editor-actions room-checkpoint-toolbar">
            <Button variant="contained" color="primary" className="room-secondary" disabled={this.state.loading || this.state.failed || this.state.busy} onClick={this.add.bind(this)}>チェックポイントを追加</Button>
            <Button variant="contained" color="primary" disabled={this.state.loading || this.state.failed || this.state.busy} onClick={this.save.bind(this)}>保存</Button>
          </div>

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
