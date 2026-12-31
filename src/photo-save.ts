/**
 * Where a Photo mode snap goes. The iPhone app cannot use `<a download>`, so it
 * writes the PNG and opens the share sheet. The website still shares when the
 * browser can, and otherwise downloads.
 */

export type PhotoSaveKind = "native" | "web-share" | "download";

export function photoSaveKind(app: boolean, canShareFiles: boolean): PhotoSaveKind {
  if (app) return "native";
  if (canShareFiles) return "web-share";
  return "download";
}

/** Turns a PNG blob into the base64 Capacitor Filesystem writes. */
export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}
