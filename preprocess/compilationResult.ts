import type { Alert } from "./alerts";

/** Every resource the compiler determined a study needs, in one result channel. */
export interface RequestedResources {
  forms: any;
  fonts: string[];
  texts: string[];
  folders: string[];
  sounds: string[];
  images: string[];
  code: string[];
  impulseResponses: string[];
  frequencyResponses: string[];
  targetSoundLists: string[];
  /** Language phrases spreadsheet. */
  phraseFile: string;
  /** Optional named phrases spreadsheet. */
  namedPhraseFile?: string;
}

export const emptyRequestedResources = (): RequestedResources => ({
  forms: {},
  fonts: [],
  texts: [],
  folders: [],
  sounds: [],
  images: [],
  code: [],
  impulseResponses: [],
  frequencyResponses: [],
  targetSoundLists: [],
  phraseFile: "",
});

export interface CompilationStatus {
  glossaryAuditVersionMismatch: boolean;
}

/** The single compiler callback shape, independent of resource-kind count. */
export type CompilationCallback = (
  user: any,
  requestedResources: RequestedResources,
  fileStringList: any,
  errors: Alert[],
  compileStatus: CompilationStatus,
) => void | Promise<void>;
