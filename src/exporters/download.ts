import type { ExportArtifact } from "./types";

export interface DownloadService {
  download(artifact: ExportArtifact): void;
}

export class BrowserDownloadService implements DownloadService {
  download(artifact: ExportArtifact): void {
    const blob = new Blob([artifact.content], { type: artifact.mediaType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = artifact.filename;
    link.dataset.sensitive = String(artifact.sensitive);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}
