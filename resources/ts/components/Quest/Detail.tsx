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
import { preparePattern } from "../Room/imagePattern";

interface Props {
  quest: IQuest;
  position: number;
  questions: Record<string, IQuestion>;
}

interface States {
  quest: IQuest;
  preparing: boolean;
  imageError: string;
}

export class QuestDetailComponent extends React.Component<Props, States> {
  state: States = { quest: this.props.quest, preparing: false, imageError: "" };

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

  private setImage = (image: string | null) => {
    const { quest } = this.state;
    quest.image_target = image;
    this.setState({ quest, imageError: "" });
  };

  private registerImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    this.setState({ preparing: true, imageError: "" });
    try {
      this.setImage(await preparePattern(file));
    } catch (error) {
      this.setState({ imageError: error.message || "図柄の写真を読み込めませんでした。" });
    } finally {
      this.setState({ preparing: false });
    }
  };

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
              <TextField variant="outlined" label="場所のヒント" value={this.state.quest.place ?? ""} onChange={this.onChangePlace.bind(this)} />
            </FormControl>
          </form>
          <fieldset className="room-target-fields" disabled={this.state.preparing}>
            <legend>探索の目印</legend>
            <p>図柄は全体が入るように正面から大きく撮ってください。図柄が未登録の場合はQRを使います。</p>
            <label className="room-link-button">
              図柄を撮影
              <input type="file" accept="image/*" capture="environment" onChange={this.registerImage} className="room-file-input" />
            </label>
            <label className="room-link-button room-secondary">
              画像を選ぶ
              <input type="file" accept="image/*" onChange={this.registerImage} className="room-file-input" />
            </label>
            {this.state.quest.image_target && <button type="button" className="room-secondary" onClick={() => this.setImage(null)}>QRに戻す</button>}
            {this.state.preparing && <p role="status">図柄を確認中…</p>}
            {this.state.imageError && <p className="room-error" role="alert">{this.state.imageError}</p>}
          </fieldset>
          <div className="room-quest-preview">
            {this.props.questions[this.state.quest.question_id] && (
              <div className="room-rune">
                <span>問題文</span>
                <p>{this.props.questions[this.state.quest.question_id].question}</p>
              </div>
            )}
            {this.state.quest.image_target && (
              <img className="room-registered-target" src={this.state.quest.image_target} alt="登録した図柄" />
            )}
            {!this.state.quest.image_target && this.state.quest.code && (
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
