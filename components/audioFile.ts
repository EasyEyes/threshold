/** Audio formats accepted for loose sounds and sound archives. */
export const AUDIO_EXTENSIONS = ["wav", "aac"] as const;

/** Extension matching is case-insensitive; the rest of a filename is not. */
export const hasAudioExtension = (name: string): boolean => {
  const dot = name.lastIndexOf(".");
  if (dot < 0) return false;
  const extension = name.slice(dot + 1).toLowerCase();
  return (AUDIO_EXTENSIONS as readonly string[]).includes(extension);
};

/** Remove a recognized audio extension; leave other names untouched. */
export const stripAudioExtension = (name: string): string =>
  hasAudioExtension(name) ? name.slice(0, name.lastIndexOf(".")) : name;
