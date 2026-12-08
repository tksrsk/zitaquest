import { HttpService } from "./Http";

export interface IQuest {
  id: number;
  question_id: number;
  no: number;
  place: string;
  code: string;
  image_target?: string | null;
}

export class QuestService extends HttpService {
  private basePath: string = "quest";

  list() {
    return this.axios.get<IQuest[]>(this.basePath);
  }

  save(data: IQuest[]) {
    return this.axios.post<IQuest[]>(this.basePath, data);
  }
  remove(id: number) {
    return this.axios.delete(this.basePath + "/" + id);
  }
}
