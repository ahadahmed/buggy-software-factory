// Starts a download of the text as a file with this name.
export function saveFile(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Revoked on the next task, so the browser has started the download.
  setTimeout(() => URL.revokeObjectURL(url));
}
