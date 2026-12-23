import {
  resourceSpreadsheetFormats,
  spreadsheetFormats,
  workbookSpreadsheetFormats,
} from "./spreadsheet/validators";
import { AUDIO_EXTENSIONS } from "../components/audioFile";

export const resourcesRepoName = "EasyEyesResources";

export const PROLIFIC_SUPPORTED_CURRENCIES: string[] = ["USD", "GBP"];

export const resourcesFileTypes = [
  "fonts",
  "forms",
  "texts",
  "folders",
  "sounds",
  "images",
  "code",
  "impulseResponses",
  "frequencyResponses",
  "targetSoundLists",
  "phrases",
] as const;

export interface IUserFileTypes {
  [key: string]: string[];
  experiments: string[];
  fonts: string[];
  forms: string[];
  texts: string[];
  folders: string[];
  sounds: string[];
  images: string[];
  code: string[];
  impulseResponses: string[];
  frequencyResponses: string[];
  targetSoundLists: string[];
  phrases: string[];
}

export const acceptableExtensions: IUserFileTypes = {
  experiments: [...spreadsheetFormats],
  fonts: ["woff", "woff2", "otf", "ttf", "svg"],
  forms: ["md", "pdf"],
  texts: ["txt"],
  folders: ["zip"],
  sounds: [...AUDIO_EXTENSIONS],
  images: ["png", "jpg", "svg", "jpeg"],
  code: ["js"],
  impulseResponses: [...resourceSpreadsheetFormats],
  frequencyResponses: [...resourceSpreadsheetFormats],
  targetSoundLists: [...resourceSpreadsheetFormats],
  phrases: [...workbookSpreadsheetFormats],
};

export const getAllUserAcceptableFileExtensions = (): string[] => {
  return [
    ...acceptableExtensions.experiments,
    ...acceptableExtensions.fonts,
    ...acceptableExtensions.forms,
    ...acceptableExtensions.texts,
    ...acceptableExtensions.folders,
    ...acceptableExtensions.sounds,
    ...acceptableExtensions.images,
    ...acceptableExtensions.code,
    ...acceptableExtensions.impulseResponses,
    ...acceptableExtensions.frequencyResponses,
    ...acceptableExtensions.targetSoundLists,
    ...acceptableExtensions.phrases,
  ];
};

export const acceptableResourcesExtensionsOfTextDataType: string[] = [
  "md",
  "txt",
];

export interface ThresholdRepoFiles {
  experiment: File | null;
  blockFiles: File[];
  fonts: File[];
  forms: File[];
  texts: File[];
  folders: File[];
  sounds: File[];
  images: File[];
  code: File[];
  impulseResponses: File[];
  frequencyResponses: File[];
  targetSoundLists: File[];
  requestedForms: string[];
  requestedFonts: string[];
  requestedTexts: string[];
  requestedFolders: string[];
  requestedSounds: string[];
  requestedImages: string[];
  requestedCode: string[];
  requestedImpulseResponses: string[];
  requestedFrequencyResponses: string[];
  requestedTargetSoundLists: string[];
  phrases: File[];
  requestedPhrases: string[];
}

export const userRepoFiles: ThresholdRepoFiles = {
  experiment: null,
  blockFiles: [],
  fonts: [],
  forms: [],
  texts: [],
  folders: [],
  sounds: [],
  images: [],
  code: [],
  impulseResponses: [],
  frequencyResponses: [],
  targetSoundLists: [],
  requestedForms: [],
  requestedFonts: [],
  requestedTexts: [],
  requestedFolders: [],
  requestedSounds: [],
  requestedImages: [],
  requestedCode: [],
  requestedImpulseResponses: [],
  requestedFrequencyResponses: [],
  requestedTargetSoundLists: [],
  phrases: [],
  requestedPhrases: [],
};
