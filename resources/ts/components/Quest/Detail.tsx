import React, { ChangeEvent } from "react";

import {
  Paper,
  Button,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
} from "@material-ui/core";

import QRCode from "qrcode.react";

import { IQuestion } from "../../service/Question";
import { IQuest } from "../../service/Quest";
import { PatternCapture } from "./PatternCapture";
import { preparePattern } from "../Room/imagePattern";

interface Props {
  quest: IQuest;
  position: number;
  busy: boolean;
  onRemove: () => void;
  questions: Record<string, IQuestion>;
}

interface States {
  quest: IQuest;
  preparing: boolean;
  capturing: boolean;
  imageError: string;
}

export class QuestDetailComponent extends React.Component<Props, States> {
  state: States = { quest: this.props.quest, preparing: false, capturing: false, imageError: "" };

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
    const { quest, preparing, capturing, imageError } = this.state;
    const { position, questions, busy, onRemove } = this.props;
    const question = questions[quest.question_id];
    const fieldId = "checkpoint-" + position;

    return (
      <Paper component="article" className="room-panel room-editor-card room-checkpoint-card" elevation={0}>
        <h2>チェックポイント {position}</h2>
        <div className="room-checkpoint-layout">
          <div className="room-checkpoint-details">
            <TextField id={fieldId + "-place"} variant="outlined" size="small" label="場所のヒント" fullWidth
              value={quest.place ?? ""} onChange={this.onChangePlace.bind(this)} />
            <FormControl variant="outlined" size="small" fullWidth>
              <InputLabel id={fieldId + "-question-label"}>問題</InputLabel>
              <Select labelId={fieldId + "-question-label"} label="問題" value={quest.question_id ?? ""} onChange={this.onChangeQuestion.bind(this)}>
                {Object.keys(questions).map((id, i) => (
                  <MenuItem key={id} value={id}>問題 {i + 1}</MenuItem>
                ))}
              </Select>
            </FormControl>
            {question && (
              <div className="room-checkpoint-question">
                <span>問題文</span>
                <p>{question.question}</p>
              </div>
            )}
          </div>
          <section className="room-target-fields" aria-labelledby={fieldId + "-target"}>
            <h3 id={fieldId + "-target"}>探索の目印</h3>
            <div className="room-checkpoint-target">
              {(quest.image_target || quest.code) && (
                <figure>
                  {quest.image_target ? (
                    <img className="room-registered-target" src={quest.image_target} alt="登録した図柄" />
                  ) : (
                    <div className="room-qr" role="img" aria-label="探索用QRコード">
                      <QRCode value={quest.code} size={112} includeMargin renderAs="svg" />
                    </div>
                  )}
                  <figcaption>{quest.image_target ? "登録した図柄" : "探索用QR"}</figcaption>
                </figure>
              )}
              <div>
                <p>{quest.image_target ? "図柄を差し替える場合は、全体が入るように正面から撮ってください。" : "図柄を登録するまでは、探索用QRを使います。"}</p>
                <div className="room-checkpoint-actions">
                  <button type="button" disabled={busy || preparing} onClick={() => this.setState({ capturing: true, imageError: "" })}>
                    図柄を撮影
                  </button>
                  <label className="room-link-button room-secondary">
                    画像を選ぶ
                    <input type="file" accept="image/*" disabled={busy || preparing} onChange={this.registerImage} className="room-file-input" />
                  </label>
                  {quest.image_target && <button type="button" className="room-secondary" disabled={busy || preparing} onClick={() => this.setImage(null)}>QRに戻す</button>}
                </div>
                {preparing && <p role="status">図柄を確認中…</p>}
                {imageError && <p className="room-error" role="alert">{imageError}</p>}
              </div>
            </div>
          </section>
        </div>
        {capturing && (
          <PatternCapture onClose={() => this.setState({ capturing: false })} onCapture={image => {
            this.setImage(image);
            this.setState({ capturing: false });
          }} />
        )}
        <div className="room-editor-card-footer">
          <Button type="button" className="room-delete-button" disabled={busy || preparing} onClick={onRemove}>削除</Button>
        </div>
      </Paper>
    );
  }
}
