export interface FolderStructureRequest {
  parameter: "targetSoundFolder" | "maskerSoundFolder" | "soundBackground";
  folderName: string;
  targetKind: string;
  /** Raw targetSoundPhrase or maskerSoundPhrase; empty selects the default. */
  phrase: string;
  /** Requested member when parameter is soundBackground. */
  soundBackgroundFile?: string;
}

export interface VocoderConditionPair {
  targetKind: string;
  targetTask: string;
  targetSoundFolder: string;
  maskerSoundFolder: string;
  targetSoundPhrase: string;
  maskerSoundPhrase: string;
}

export interface FolderStructureFile extends FolderStructureRequest {
  file: any;
  /** Legacy shape retained for direct folderStructureCheck callers. */
  name?: { name: string; targetKind: string } | string;
  parameter: FolderStructureRequest["parameter"];
}

export const folderStructureRequestKey = (
  request: FolderStructureRequest,
): string =>
  JSON.stringify([
    request.parameter,
    request.folderName,
    request.targetKind,
    request.phrase,
    request.soundBackgroundFile ?? "",
  ]);
