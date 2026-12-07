import React, { ChangeEvent } from "react";

import {
  Grid,
  Paper,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
} from "@material-ui/core";

import QRCode from "qrcode.react";

import { IQuestion } from "../../service/Question";
import { IQuest } from "../../service/Quest";

interface Props {
  quest: IQuest;
  position: number;
  questions: Record<string, IQuestion>;
}

interface States {
  quest: IQuest;
}

export class QuestDetailComponent extends React.Component<Props, States> {
  state: States = { quest: this.props.quest };

  componentDidUpdate(previous: Props) {
    if (previous.quest !== this.props.quest) {
      this.setState({ quest: this.props.quest });
    }
  }

  private onChangeQuestion(event: ChangeEvent<{ value: unknown }>) {
    const quest = this.state.quest;
    quest.question_id = +(event.target as HTMLInputElement).value;

    this.setState({ quest });
  }

  private onChangePlace(event: ChangeEvent) {
    const quest = this.state.quest;
    quest.place = (event.target as HTMLInputElement).value;

    this.setState({ quest });
  }

  render() {
    return (
      <Grid item>
        <Paper className="room-panel room-editor-card" elevation={3}>
          <h2>チェックポイント {this.props.position}</h2>
          <form noValidate className="room-editor-fields">
            <FormControl>
              <InputLabel>問題</InputLabel>
              <Select value={this.state.quest.question_id ?? ""} onChange={this.onChangeQuestion.bind(this)}>
                {Object.keys(this.props.questions).map((id, i) => (
                  <MenuItem key={id} value={id}>問題 { i + 1 }</MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl>
              <TextField variant="outlined" label="QRを置く場所" value={this.state.quest.place ?? ""} onChange={this.onChangePlace.bind(this)} />
            </FormControl>
          </form>
          <div className="room-quest-preview">
            {this.props.questions[this.state.quest.question_id] && (
              <div className="room-rune">
                <span>問題文</span>
                <p>{this.props.questions[this.state.quest.question_id].question}</p>
              </div>
            )}
            {this.state.quest.code && (
              <div className="room-qr" role="img" aria-label="探索用QRコード">
                <QRCode value={this.state.quest.code} includeMargin renderAs="svg" />
              </div>
            )}
          </div>
        </Paper>
      </Grid>
    );
  }
}
