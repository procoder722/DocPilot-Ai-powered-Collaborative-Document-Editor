// SVG is left out on purpose: it can carry scripts. Only raster formats are accepted.
const ALLOWED = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const MAX_IMAGE_BYTES = 1024 * 1024; // 1 MB while images are stored in the browser

export function validateImageFile(file) {
  if (!file) return "No file was selected.";
  if (!ALLOWED.includes(file.type)) return "Use a PNG, JPEG, WebP or GIF image.";
  if (file.size > MAX_IMAGE_BYTES) return "That image is over 1 MB. Choose a smaller one.";
  return null;
}

export function readImageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === "string" && result.startsWith("data:image/")) resolve(result);
      else reject(new Error("The file could not be read as an image."));
    };
    reader.onerror = () => reject(new Error("The file could not be read."));
    reader.readAsDataURL(file);
  });
}

export function altFromName(name) {
  return String(name ?? "image")
    .replace(/\.[^.]+$/, "")
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .slice(0, 80);
}
