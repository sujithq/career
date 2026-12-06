import { CareerModel } from "../domain/career-model";
import { demoDataset } from "../domain/demo-data";

export class CareerSession {
  private current: CareerModel | null = null;

  get model(): CareerModel {
    if (!this.current) throw new Error("No career model is loaded");
    return this.current;
  }

  replace(model: CareerModel): void {
    this.current = model;
  }

  resetToDemo(): CareerModel {
    this.clear();
    const model = new CareerModel(demoDataset);
    this.replace(model);
    return model;
  }

  clear(): void {
    this.current = null;
  }
}
