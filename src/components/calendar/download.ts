/** Save generated text as a file, without a server */
export function downloadIcs(filename: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // some browsers read the Blob after click() returns
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
