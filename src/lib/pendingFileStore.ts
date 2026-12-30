export const MAX_BATCH_PHOTOS = 5;

let pendingFiles: File[] = [];

export function setPendingPickedFiles(files: File[]): void {
  pendingFiles = files.slice(0, MAX_BATCH_PHOTOS);
}

export function consumePendingPickedFiles(): File[] {
  const files = pendingFiles;
  pendingFiles = [];
  return files;
}
