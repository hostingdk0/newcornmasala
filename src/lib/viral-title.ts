export function defaultViralTitle(publicId: number) {
  return `Instagram Viral Video ${publicId}`;
}

export function isDefaultViralTitle(title: string, publicId?: number) {
  const trimmed = title.trim();
  if (publicId) return trimmed === defaultViralTitle(publicId);
  return /^Instagram Viral Video \d+$/.test(trimmed);
}
