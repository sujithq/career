import { CareerModel } from "../domain/career-model";
import { normalizeCareerDataset } from "./normalizer";
import type {
  PdfCareerParser,
  PdfFormatDetector,
  PdfProgressHandler,
  PdfReader
} from "./types";

export class CareerIngestionService {
  constructor(
    private readonly reader: PdfReader,
    private readonly detector: PdfFormatDetector,
    private readonly parsers: PdfCareerParser[]
  ) {}

  async import(file: File, onProgress?: PdfProgressHandler): Promise<CareerModel> {
    const document = await this.reader.read(file, onProgress);
    const format = this.detector.detect(document.pages);
    const parser = this.parsers.find((candidate) => candidate.format === format);
    if (!parser) throw new Error(`No PDF parser is configured for ${format}`);
    return new CareerModel(
      normalizeCareerDataset(parser.parse(document.pages, document.filename))
    );
  }
}
