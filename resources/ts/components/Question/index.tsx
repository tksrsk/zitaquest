import React from "react";
import { Shell } from "../Room/Shell";
import { LegacyTheme } from "../LegacyTheme";

import { Button } from "@material-ui/core";

import { QuestionService, IQuestion } from "../../service/Question";
import { QuestionDetailComponent } from "./Detail";

interface Props {
}

interface States {
  questions: { [k: string]: IQuestion };
}

export class QuestionComponent extends React.Component<Props, States> {
  private questionService: QuestionService = new QuestionService;

  constructor(props: Props) {
    super(props);

    this.state = { questions: {} };
    this.questionService.list().then(res => {
      this.setState({ questions: res.data });
    });
  }

  private add() {
    const question: IQuestion = {} as IQuestion;
    const index = (Math.max(0, ...Object.keys(this.state.questions).map(k => +k)) + 1).toString();
    const { questions } = this.state;

    questions[index] = question;

    this.setState({ questions });
  }

  private remove(id: string) {
    this.setState(({ questions }) => {
      const remaining = { ...questions };
      delete remaining[id];
      return { questions: remaining };
    });
  }

  render() {
    return (
      <LegacyTheme>
        <Shell>
          <h1>問題を作る</h1>

          <div className="room-editor-list">
            {Object.keys(this.state.questions).map(id => (
              <QuestionDetailComponent key={id} fieldId={"question-" + id} question={this.state.questions[id]} onRemove={() => this.remove(id)} />
            ))}
          </div>

          <div className="room-editor-actions">
            <Button variant="contained" color="primary" onClick={this.add.bind(this)}>問題を追加</Button>
          </div>
        </Shell>
      </LegacyTheme>
    );
  }
}
