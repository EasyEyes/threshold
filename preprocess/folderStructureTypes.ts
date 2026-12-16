export interface FolderStructureRequest {
  parameter: "targetSoundFolder" | "maskerSoundFolder";
  folderName: string;
  targetKind: string;
  /** Raw targetSoundPhrase or maskerSoundPhrase; empty selects the default. */
  phrase: string;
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
  parameter: "targetSoundFolder" | "maskerSoundFolder";
}

export const folderStructureRequestKey = (
  request: FolderStructureRequest,
): string =>
  JSON.stringify([
    request.parameter,
    request.folderName,
    request.targetKind,
    request.phrase,
  ]);
