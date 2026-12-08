import React, { ChangeEvent } from "react";

import {
  Paper,
  Button,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Snackbar,
} from "@material-ui/core";

import { QuestionService, IQuestion } from "../../service/Question";

interface Props {
  question: IQuestion;
  fieldId: string;
  onRemove: () => void;
}

interface States {
  error: string;
  busy: boolean;
  question: IQuestion;
}

export class QuestionDetailComponent extends React.Component<Props, States> {
  private questionService: QuestionService = new QuestionService;

  constructor(props: Props) {
    super(props);

    this.state = { error: "", busy: false, question: { ...props.question }};
  }

  private onChangeLevel(event: ChangeEvent<{ value: unknown }>) {
    const question = { ...this.state.question, level: +(event.target as HTMLInputElement).value };

    this.setState({ question });
  }

  private onChangeQuestion(event: ChangeEvent) {
    const question = { ...this.state.question, question: (event.target as HTMLInputElement).value };

    this.setState({ question });
  }

  private onChangeHint(event: ChangeEvent) {
    const question = { ...this.state.question, hint: (event.target as HTMLInputElement).value };

    this.setState({ question });
  }

  private onChangeAnswer(event: ChangeEvent) {
    const question = { ...this.state.question, answer: (event.target as HTMLInputElement).value };

    this.setState({ question });
  }

  private offError() {
    this.setState({ error: "" });
  }

  private async save() {
    if (this.state.busy) return;
    this.setState({ busy: true, error: "" });
    try {
      const { data } = await this.questionService.save(this.state.question);
      if (typeof data === "object") {
        this.setState(({ question }) => ({ question: { ...question, id: data.id } }));
      }
    } catch {
      this.setState({ error: "保存に失敗しました。" });
    } finally {
      this.setState({ busy: false });
    }
  }

  private async remove() {
    if (this.state.busy || !window.confirm("この問題を削除しますか？")) return;
    const { id } = this.state.question;
    this.setState({ busy: true, error: "" });
    try {
      if (id) await this.questionService.remove(id);
    } catch (failure) {
      if (failure.response?.status !== 404) {
        this.setState({
          error: failure.response?.status === 409 ? failure.response.data.message : "削除に失敗しました。",
          busy: false,
        });
        return;
      }
    }
    this.props.onRemove();
  }

  render() {
    const { fieldId } = this.props;
    const { busy, error, question } = this.state;

    return (
      <>
        <Paper component="article" className="room-panel room-editor-card room-question-card" elevation={0}>
          <form noValidate onSubmit={event => { event.preventDefault(); this.save(); }}>
            <div className="room-question-fields">
              <TextField id={fieldId + "-prompt"} variant="outlined" label="問題文" multiline rows={7} fullWidth
                defaultValue={question.question ?? ""} onChange={this.onChangeQuestion.bind(this)} />
              <div className="room-question-settings">
                <FormControl variant="outlined" size="small" fullWidth>
                  <InputLabel id={fieldId + "-level-label"}>難易度</InputLabel>
                  <Select labelId={fieldId + "-level-label"} label="難易度" value={question.level ?? ""} onChange={this.onChangeLevel.bind(this)}>
                    <MenuItem value="1">簡単</MenuItem>
                    <MenuItem value="2">普通</MenuItem>
                    <MenuItem value="3">難しい</MenuItem>
                  </Select>
                </FormControl>
                <TextField id={fieldId + "-answer"} variant="outlined" size="small" label="回答" fullWidth
                  defaultValue={question.answer ?? ""} onChange={this.onChangeAnswer.bind(this)} />
                <TextField id={fieldId + "-hint"} variant="outlined" size="small" label="ヒント" fullWidth
                  defaultValue={question.hint ?? ""} onChange={this.onChangeHint.bind(this)} />
              </div>
            </div>
            <div className="room-editor-card-footer">
              <Button type="button" className="room-delete-button" disabled={busy} onClick={() => this.remove()}>削除</Button>
              <Button type="submit" variant="contained" color="primary" disabled={busy}>保存</Button>
            </div>
          </form>
        </Paper>

        <Snackbar
          anchorOrigin={{ vertical: "top", horizontal: "center" }}
          open={Boolean(error)}
          autoHideDuration={2000}
          onClose={this.offError.bind(this)}
          message={error}
        />
      </>
    );
  }
}
