//targetKind: sound
/*
    Example folder structure:

        -{NameOfFolder}.zip
            -{NameOfFile1}.wav
            -{NameOfFile2}.wav
            -{NameOfFile3}.wav
            -{NameOfFile4}.wav
*/
//******************************************************* */

// targetKind: VocoderPhrase

/*
    Example folder structure for targetPhrase - "Ready #CallSign GoTo #Color #Number Now"

        -{NameOfFolder}.zip
            -NameOfFolder
                -Talker1
                    -Callsign
                        -Arrow.hi.wav
                        -Arrow.lo.wav
                        -Baron.hi.wav
                        -Baron.lo.wav
                        -Charlie.hi.wav
                        -Charlie.lo.wav
                    -Color
                        -Blue.hi.wav
                        -Blue.lo.wav
                        -Green.hi.wav
                        -Green.lo.wav
                        -Red.hi.wav
                        -Red.lo.wav
                    -Number
                        -One.hi.wav
                        -One.lo.wav
                        -Two.hi.wav
                        -Two.lo.wav
                    -Ready.hi.wav
                    -Ready.lo.wav
                    -GoTo.hi.wav
                    -GoTo.lo.wav
                    -Now.hi.wav
                    -Now.lo.wav
                -Talker2
                    ......
*/

//********************************************************** */

import JSZip from "jszip";
import Swal from "sweetalert2";

import {
  Alert,
  IMAGE_FOLDER_INVALID_EXTENSION_FILES,
  IMAGE_FOLDER_INVALID_NUMBER_OF_FILES,
  IMAGE_FOLDER_INVALID_NUMBER_OF_OPTIONS,
  INVALID_FOLDER_STRUCTURE,
  SOUND_BACKGROUND_ARCHIVE_MEMBER_INVALID,
  VOCODER_FOLDER_INVALID_STRUCTURE,
  VOCODER_FOLDER_MISSING_PHRASE_CONTENT,
  VOCODER_TALKER_COLLISION,
  VOCODER_WORD_PAIR_COLLISION,
} from "./alerts";
import { getUserInfo } from "./user";
import { tempAccessToken } from "./global";
import { getGlossary } from "../parameters/glossaryRegistry";
import { GitLabOAuthClient } from "./auth/gitlabOAuthClient";
import { searchProjectByName } from "./gitlabSearch";
import { resourcesRepoName } from "./constants";
import {
  VOCODER_TARGET_PHRASE,
  VOCODER_MASKER_PHRASE,
  hasVocoderAudioExtension,
  parseVocoderZipEntry,
  resolveVocoderPhrase,
  vocoderPhraseCategories,
  vocoderWordPairOptions,
} from "../components/vocoderPhraseScript";
import { matchingSoundBackgroundArchiveEntries } from "../components/soundBackgroundRef";
import {
  folderStructureRequestKey,
  type FolderStructureFile,
  type FolderStructureRequest,
  type VocoderConditionPair,
} from "./folderStructureTypes";

export type FolderStructureReader = (
  request: FolderStructureRequest,
) => Promise<any>;

export const checkFolderStructureRequests = async (
  requests: FolderStructureRequest[],
  conditionPairs: VocoderConditionPair[],
  readFile: FolderStructureReader,
): Promise<{ errors: Alert[]; files: FolderStructureFile[] }> => {
  const files: FolderStructureFile[] = [];
  await Promise.all(
    requests.map(async (request) => {
      const file = await readFile(request);
      if (file == null) return;
      files.push({
        ...request,
        file,
        name: { name: request.folderName, targetKind: request.targetKind },
      });
    }),
  );
  const errors = await folderStructureCheck(files, conditionPairs);
  return { errors, files };
};

export const getRequestedFoldersForStructureCheck = async (
  requests: FolderStructureRequest[],
  conditionPairs: VocoderConditionPair[],
  gitlabOAuthClient: GitLabOAuthClient,
): Promise<{ errors: Alert[]; files: FolderStructureFile[] }> => {
  if (!tempAccessToken.t) {
    console.log("tempAccessToken is null", tempAccessToken);
    return { errors: [], files: [] };
  }

  Swal.fire({
    title: "Checking folder structure...",
    allowOutsideClick: false,
    allowEscapeKey: false,
    allowEnterKey: false,
    didOpen: () => {
      Swal.showLoading();
    },
  });

  try {
    const [user] = await getUserInfo(tempAccessToken.t);
    const easyEyesResourcesRepo = await searchProjectByName(
      user,
      resourcesRepoName,
    );
    const repoID = parseInt(easyEyesResourcesRepo.id);
    return await checkFolderStructureRequests(
      requests,
      conditionPairs,
      async (request) => {
        const encodedFilePath = processPath(request.folderName + ".zip");
        const response = await gitlabOAuthClient.apiRequest(
          `/projects/${repoID}/repository/files/${encodedFilePath}/?ref=master`,
        );
        return JSON.parse(await response.text()).content;
      },
    );
  } finally {
    Swal.close();
  }
};

export const getImageFiles = async (
  folderNamesObjectList: any[],
  gitlabOAuthClient: GitLabOAuthClient,
): Promise<any[]> => {
  const files: any[] = [];
  if (!tempAccessToken.t) {
    console.log("tempAccessToken is null", tempAccessToken);
    return [];
  }
  const [user] = await getUserInfo(tempAccessToken.t);

  const easyEyesResourcesRepo = await searchProjectByName(
    user,
    resourcesRepoName,
  );

  const repoID = parseInt(easyEyesResourcesRepo.id);

  const targetImageFolderList = folderNamesObjectList.map(
    (folder) => folder.targetImageFolder,
  );

  await Promise.all(
    targetImageFolderList.map(async (folder) => {
      const encodedFilePath = encodeGitlabFilePath(`folders/${folder}.zip`);
      const response = await gitlabOAuthClient.apiRequest(
        `/projects/${repoID}/repository/files/${encodedFilePath}/?ref=master`,
      );
      const content = JSON.parse(await response.text()).content;
      files.push({ name: folder, file: content });
    }),
  );

  return folderNamesObjectList.map((folder) => ({
    targetImageFolder: folder.targetImageFolder,
    targetImageReplacementBool: folder.targetImageReplacementBool,
    targetImageExclude: folder.targetImageExclude,
    targetImageFoilsExclude: folder.targetImageFoilsExclude,
    responseMaxOptions: folder.responseMaxOptions,
    file: files.find((file) => file.name === folder.targetImageFolder)?.file,
    conditionTrials: folder.conditionTrials,
    columnLetter: folder.columnLetter,
  }));
};

export const getTargetSoundListFiles = async (
  targetSoundListFiles: any[],
  gitlabOAuthClient: GitLabOAuthClient,
) => {
  const files: any[] = [];
  if (!tempAccessToken.t) {
    console.log("tempAccessToken is null", tempAccessToken);
    return [];
  }
  const [user] = await getUserInfo(tempAccessToken.t);
  const easyEyesResourcesRepo = await searchProjectByName(
    user,
    resourcesRepoName,
  );
  const repoID = parseInt(easyEyesResourcesRepo.id);

  const uniqueTargetSoundListFiles = [...new Set(targetSoundListFiles)];
  await Promise.all(
    uniqueTargetSoundListFiles.map(async (targetSoundListFile) => {
      const encodedFilePath = encodeGitlabFilePath(
        `targetSoundLists/${targetSoundListFile}`,
      );
      const response = await gitlabOAuthClient.apiRequest(
        `/projects/${repoID}/repository/files/${encodedFilePath}/?ref=master`,
      );
      const content = JSON.parse(await response.text()).content;
      files.push({ name: targetSoundListFile, file: content });
    }),
  );
  return files;
};

export const doesFileNameContainIgnoreDirectory = (
  filename: string,
  ignoreDirectories: string[],
) => {
  for (const ignoreDirectory of ignoreDirectories) {
    if (filename.includes(ignoreDirectory)) {
      return true;
    }
  }
  return false;
};

export const getTotalNumberOfOptions = (imageFileObjectList: any[]) => {
  // Create a map of targetImageFolder and the number of unique images needed
  // We need to calculate based on:
  // 1. targetImageExclude: affects target selection ("none", "pastTargets", "pastTargetsAndFoils")
  // 2. targetImageFoilsExclude: affects foil selection ("none", "pastTargets", "pastTargetsAndFoils")
  // 3. responseMaxOptions: number of options per trial (1 target + n-1 foils)
  // 4. conditionTrials: number of trials per condition
  // 5. targetImageReplacementBool: whether images can be reused within a condition

  const targetImageFolderToOptions: Map<string, number> = new Map();

  // Group by targetImageFolder to calculate total requirements
  const folderGroups: Map<string, any[]> = new Map();

  for (const imageFileObject of imageFileObjectList) {
    const targetImageFolder = imageFileObject.targetImageFolder;
    if (!folderGroups.has(targetImageFolder)) {
      folderGroups.set(targetImageFolder, []);
    }
    folderGroups.get(targetImageFolder)!.push(imageFileObject);
  }

  for (const [targetImageFolder, conditions] of folderGroups) {
    let maxImagesNeeded = 0;

    // Calculate worst-case scenario for this folder across all conditions
    let totalTargetsNeeded = 0;
    let totalFoilsNeeded = 0;
    let hasNoReplacementCondition = false;

    // Determine the most restrictive exclusion policies across all conditions
    let mostRestrictiveTargetExclude = "none";
    let mostRestrictiveFoilsExclude = "none";

    let hasShowAllImagesCondition = false;

    for (const condition of conditions) {
      const conditionTrials = condition.conditionTrials;
      const responseMaxOptions = condition.responseMaxOptions;
      const isShowAllImages = isNaN(responseMaxOptions);

      const targetImageReplacementBool = condition.targetImageReplacementBool;
      const targetImageExclude = condition.targetImageExclude || "pastTargets"; // default
      const targetImageFoilsExclude =
        condition.targetImageFoilsExclude || "none"; // default

      // Track if any condition shows all images
      if (isShowAllImages) {
        hasShowAllImagesCondition = true;
      }

      // Track if any condition doesn't allow replacement
      if (
        targetImageReplacementBool === "FALSE" ||
        targetImageReplacementBool === false
      ) {
        hasNoReplacementCondition = true;
      }

      // Update most restrictive policies
      if (
        targetImageExclude === "pastTargetsAndFoils" ||
        (targetImageExclude === "pastTargets" &&
          mostRestrictiveTargetExclude === "none")
      ) {
        mostRestrictiveTargetExclude = targetImageExclude;
      }

      if (
        targetImageFoilsExclude === "pastTargetsAndFoils" ||
        (targetImageFoilsExclude === "pastTargets" &&
          mostRestrictiveFoilsExclude === "none")
      ) {
        mostRestrictiveFoilsExclude = targetImageFoilsExclude;
      }

      // Calculate targets and foils needed for this condition
      totalTargetsNeeded += conditionTrials;
      if (!isShowAllImages) {
        totalFoilsNeeded += conditionTrials * (responseMaxOptions - 1);
      }
      // Note: For showAllImages conditions, we can't calculate foils here since we don't know folder size yet
    }

    // Special handling for "show all images" conditions
    if (hasShowAllImagesCondition) {
      // When responseMaxOptions is NaN, we show ALL images in the folder per trial:
      // - 1 target per trial (affected by targetImageExclude)
      // - All remaining images as foils (affected by targetImageFoilsExclude)

      if (
        mostRestrictiveTargetExclude === "pastTargetsAndFoils" ||
        mostRestrictiveFoilsExclude === "pastTargetsAndFoils"
      ) {
        // If either restriction excludes "pastTargetsAndFoils", then after the first trial,
        // ALL images are marked as used (1 as target, rest as foils), making subsequent trials impossible
        maxImagesNeeded = totalTargetsNeeded * 1000; // Effectively infinite requirement
      } else if (
        mostRestrictiveTargetExclude === "pastTargets" &&
        mostRestrictiveFoilsExclude === "none"
      ) {
        // Only targets are restricted - each trial uses 1 target, foils can be reused
        // Need enough images to have a different target for each trial
        maxImagesNeeded = totalTargetsNeeded;
      } else if (
        mostRestrictiveTargetExclude === "pastTargets" &&
        mostRestrictiveFoilsExclude === "pastTargets"
      ) {
        // Both targets and foils exclude pastTargets only
        // Each trial: 1 image becomes "used target", rest become "used foils"
        // But foils only exclude "pastTargets", so previous foils can be reused as foils
        // Still need enough targets for each trial
        maxImagesNeeded = totalTargetsNeeded;
      } else if (
        mostRestrictiveTargetExclude === "none" &&
        mostRestrictiveFoilsExclude === "pastTargets"
      ) {
        // Targets can be reused, but foils exclude pastTargets
        // Since we only use 1 target per trial, and foils exclude pastTargets, this should work
        // Need at least 2 images (1 can be target repeatedly, others can be foils)
        maxImagesNeeded = 2;
      } else {
        // No restrictions ("none" for both) - any number of images works since they can all be reused
        maxImagesNeeded = 1; // Just need at least one image
      }
    } else {
      // Calculate total unique images needed based on exclusion policies (original logic)
      if (
        mostRestrictiveTargetExclude === "pastTargetsAndFoils" &&
        mostRestrictiveFoilsExclude === "pastTargetsAndFoils"
      ) {
        // Both targets and foils exclude past targets and foils - need unique images for all
        maxImagesNeeded = totalTargetsNeeded + totalFoilsNeeded;
      } else if (
        mostRestrictiveTargetExclude === "pastTargetsAndFoils" &&
        mostRestrictiveFoilsExclude === "pastTargets"
      ) {
        // Targets exclude all past, foils exclude past targets only
        // Foils can reuse images that were used as foils before
        maxImagesNeeded =
          totalTargetsNeeded +
          Math.min(totalFoilsNeeded, totalTargetsNeeded + totalFoilsNeeded);
      } else if (
        mostRestrictiveTargetExclude === "pastTargets" &&
        mostRestrictiveFoilsExclude === "pastTargetsAndFoils"
      ) {
        // Targets exclude past targets, foils exclude past targets and foils
        maxImagesNeeded = Math.max(
          totalTargetsNeeded,
          totalTargetsNeeded + totalFoilsNeeded,
        );
      } else if (
        mostRestrictiveTargetExclude === "pastTargets" &&
        mostRestrictiveFoilsExclude === "pastTargets"
      ) {
        // Both exclude past targets only
        maxImagesNeeded = totalTargetsNeeded + totalFoilsNeeded;
      } else if (
        mostRestrictiveTargetExclude === "pastTargets" &&
        mostRestrictiveFoilsExclude === "none"
      ) {
        // Only targets have restrictions
        maxImagesNeeded = totalTargetsNeeded;
      } else if (
        mostRestrictiveTargetExclude === "none" &&
        mostRestrictiveFoilsExclude === "pastTargets"
      ) {
        // Only foils have target restrictions
        maxImagesNeeded = Math.max(totalTargetsNeeded, totalFoilsNeeded);
      } else if (
        mostRestrictiveTargetExclude === "none" &&
        mostRestrictiveFoilsExclude === "pastTargetsAndFoils"
      ) {
        // Foils exclude all past usage
        maxImagesNeeded = totalFoilsNeeded;
      } else {
        // No restrictions ("none" for both) - but still need enough for simultaneous options
        const maxResponseOptions = Math.max(
          ...conditions.map((c) =>
            isNaN(c.responseMaxOptions) ? 1 : c.responseMaxOptions,
          ),
        );
        maxImagesNeeded = maxResponseOptions;
      }

      // If any condition doesn't allow replacement, we need at least as many images as trials
      if (hasNoReplacementCondition) {
        const maxTrialsInCondition = Math.max(
          ...conditions.map((c) => c.conditionTrials),
        );
        maxImagesNeeded = Math.max(maxImagesNeeded, maxTrialsInCondition);
      }
    }
    targetImageFolderToOptions.set(targetImageFolder, maxImagesNeeded);
  }

  return targetImageFolderToOptions;
};
export const folderStructureCheckImage = async (imageFileObjectList: any[]) => {
  const errors: Alert[] = [];

  const totalNumberOfOptions = getTotalNumberOfOptions(imageFileObjectList);

  for (let i = 0; i < imageFileObjectList.length; i++) {
    const imageFileObject = imageFileObjectList[i];
    const imageFolder = imageFileObject.targetImageFolder;
    const imageReplacementBool = imageFileObject.targetImageReplacementBool;
    const conditionTrials = imageFileObject.conditionTrials;
    const file = imageFileObject.file;
    const ignoreDirectories = ["__MACOSX"];
    const Zip = new JSZip();
    await Zip.loadAsync(file, { base64: true }).then(async (zip) => {
      const files = Object.keys(zip.files);
      const imageFiles = files.filter((file) => {
        const isFileExtensionCorrect =
          file.endsWith(".png") || file.endsWith(".jpg");
        const isDirectory = zip.files[file].dir;
        const isIgnoreDirectory = doesFileNameContainIgnoreDirectory(
          file,
          ignoreDirectories,
        );
        return isFileExtensionCorrect && !isDirectory && !isIgnoreDirectory;
      });
      if (imageFiles.length === 0) {
        errors.push(
          IMAGE_FOLDER_INVALID_EXTENSION_FILES(
            "targetImageFolder",
            imageFolder,
            imageFileObject.columnLetter,
          ),
        );
      }

      const defaultImageReplacementBool =
        getGlossary()["targetImageReplacementBool"].default;
      const targetImageReplacementBool =
        imageReplacementBool === undefined || imageReplacementBool === ""
          ? defaultImageReplacementBool
          : imageReplacementBool;
      if (targetImageReplacementBool === "FALSE") {
        if (imageFiles.length < conditionTrials) {
          errors.push(
            IMAGE_FOLDER_INVALID_NUMBER_OF_FILES(
              "targetImageFolder",
              imageFolder,
              conditionTrials,
              imageFileObject.columnLetter,
            ),
          );
        }
      }

      if (totalNumberOfOptions.has(imageFolder)) {
        const totalOptions = totalNumberOfOptions.get(imageFolder);
        if (totalOptions && imageFiles.length < totalOptions) {
          errors.push(
            IMAGE_FOLDER_INVALID_NUMBER_OF_OPTIONS(
              "targetImageFolder",
              imageFolder,
              totalOptions,
              imageFileObject.columnLetter,
            ),
          );
        }
      }
    });
  }

  return errors;
};

export const getImpulseResponseFiles = async (
  fileNames: string[],
  gitlabOAuthClient: GitLabOAuthClient,
): Promise<any[]> => {
  if (!tempAccessToken.t) {
    console.log("tempAccessToken is null", tempAccessToken);
    return [];
  }

  const [user] = await getUserInfo(tempAccessToken.t);
  const easyEyesResourcesRepo = await searchProjectByName(
    user,
    resourcesRepoName,
  );
  const repoID = parseInt(easyEyesResourcesRepo.id);

  const files: any[] = [];

  await Promise.all(
    fileNames.map(async (fileName) => {
      const encodedFilePath = encodeGitlabFilePath(
        "impulseResponses/" + fileName,
      );
      try {
        const response = await gitlabOAuthClient.apiRequest(
          `/projects/${repoID}/repository/files/${encodedFilePath}/?ref=master`,
        );
        const content = await response.text();
        files.push({
          name: fileName,
          file: JSON.parse(content).content,
        });
      } catch (error) {
        console.error("Error fetching file", fileName, error);
      }
    }),
  );
  return files;
};

/**
 * Retrieves frequency response files from userRepoFiles
 * @param requestedFiles List of requested frequency response file names
 * @returns Array of frequency response file objects
 */
export const getFrequencyResponseFiles = async (
  fileNames: string[],
  gitlabOAuthClient: GitLabOAuthClient,
): Promise<any[]> => {
  if (!tempAccessToken.t) {
    console.log("tempAccessToken is null", tempAccessToken);
    return [];
  }

  const [user] = await getUserInfo(tempAccessToken.t);
  const easyEyesResourcesRepo = await searchProjectByName(
    user,
    resourcesRepoName,
  );
  const repoID = parseInt(easyEyesResourcesRepo.id);

  const files: any[] = [];

  await Promise.all(
    fileNames.map(async (fileName) => {
      const encodedFilePath = encodeGitlabFilePath(
        "frequencyResponses/" + fileName,
      );
      try {
        const response = await gitlabOAuthClient.apiRequest(
          `/projects/${repoID}/repository/files/${encodedFilePath}/?ref=master`,
        );
        const content = await response.text();
        files.push({ name: fileName, file: JSON.parse(content).content });
      } catch (error) {
        console.error("Error fetching file", fileName, error);
      }
    }),
  );
  return files;
};

/**
 * Retrieves font files from userRepoFiles as ArrayBuffer for WASM processing
 * @param fontNames List of requested font file names
 * @param gitlabOAuthClient
 * @returns Array of font file objects with ArrayBuffer data
 */
export const getFontFilesForValidation = async (
  fontNames: string[],
  gitlabOAuthClient: GitLabOAuthClient,
): Promise<{ name: string; data: ArrayBuffer }[]> => {
  if (!tempAccessToken.t) {
    console.log("tempAccessToken is null", tempAccessToken);
    return [];
  }

  const [user] = await getUserInfo(tempAccessToken.t);
  const easyEyesResourcesRepo = await searchProjectByName(
    user,
    resourcesRepoName,
  );
  const repoID = parseInt(easyEyesResourcesRepo.id);

  const files: { name: string; data: ArrayBuffer }[] = [];

  await Promise.all(
    fontNames.map(async (fileName) => {
      const encodedFilePath = encodeGitlabFilePath("fonts/" + fileName);
      try {
        const response = await gitlabOAuthClient.apiRequest(
          `/projects/${repoID}/repository/files/${encodedFilePath}/?ref=master`,
        );
        const content = await response.json();
        if (content.content) {
          const binaryString = atob(content.content);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          files.push({ name: fileName, data: bytes.buffer });
        }
      } catch (error) {
        console.error("Error fetching font file", fileName, error);
      }
    }),
  );
  return files;
};

/**
 * Retrieves font files from local filesystem as ArrayBuffer for WASM processing (node mode)
 * @param fontNames List of requested font file names
 * @param fontDirectory Path to the fonts directory
 * @returns Array of font file objects with ArrayBuffer data
 */
export const getFontFilesForValidationLocal = async (
  fontNames: string[],
  fontDirectory: string,
): Promise<{ name: string; data: ArrayBuffer }[]> => {
  const { readFilesAsArrayBuffers } = await import("./nodeLocal.js");
  return await readFilesAsArrayBuffers(fontDirectory, fontNames);
};

const folderStructureCheckSoundBackground = async (
  folder: FolderStructureFile,
): Promise<Alert | null> => {
  const fileName = folder.soundBackgroundFile;
  if (!fileName) return null;
  const archiveName = `${folder.folderName}.zip`;
  try {
    const zip = await new JSZip().loadAsync(folder.file, { base64: true });
    const matches = matchingSoundBackgroundArchiveEntries(
      Object.keys(zip.files),
      fileName,
    );
    if (matches.length === 1) return null;
    return SOUND_BACKGROUND_ARCHIVE_MEMBER_INVALID(
      archiveName,
      fileName,
      matches.length === 0 ? "missing" : "ambiguous",
    );
  } catch {
    return SOUND_BACKGROUND_ARCHIVE_MEMBER_INVALID(
      archiveName,
      fileName,
      "unreadable",
    );
  }
};

//folders Object[]:  [{name: "", file: File}, {name: "", file: File}]
export const folderStructureCheck = async (
  folders: FolderStructureFile[],
  vocoderConditions: VocoderConditionPair[] = [],
): Promise<Alert[]> => {
  const errors: any[] = [];
  const inspections = new Map<string, VocoderFolderInspection>();

  await Promise.all(
    (folders as FolderStructureFile[]).map(async (folder) => {
      if (folder.parameter === "soundBackground") {
        const error = await folderStructureCheckSoundBackground(folder);
        if (error) errors.push(error);
      } else if (folder.targetKind === "sound") {
        const error = await folderStructureCheckSound(folder);
        if (error) errors.push(error);
      } else if (folder.targetKind === "vocoderPhrase") {
        const inspection = await inspectVocoderFolder(folder);
        inspections.set(
          folderStructureRequestKey({
            parameter: folder.parameter,
            folderName: inspection.folderName,
            targetKind: folder.targetKind,
            phrase: folder.phrase ?? "",
          }),
          inspection,
        );
        errors.push(...inspection.alerts);
      }
    }),
  );
  if (vocoderConditions.length)
    errors.push(...checkVocoderConditionPairs(vocoderConditions, inspections));

  return Promise.resolve(errors);
};

export const folderStructureCheckSound = async (folder: any): Promise<any> => {
  const folderName = folder.name?.name ?? String(folder.name ?? "");
  try {
    const zip = await new JSZip().loadAsync(folder.file, { base64: true });
    const hasSoundFile = Object.keys(zip.files).some((fileName) => {
      const isFileAtRoot = fileName.split("/").length === 1;
      const isDirectory = zip.files[fileName].dir;
      return isFileAtRoot && verifyFileNameExtension(fileName) && !isDirectory;
    });
    return hasSoundFile
      ? null
      : INVALID_FOLDER_STRUCTURE(folderName, folder.parameter);
  } catch {
    return INVALID_FOLDER_STRUCTURE(folderName, folder.parameter);
  }
};

interface VocoderTalkerContent {
  /** Explicit phrase word -> set of frequencies present ("hi", "lo", …). */
  words: Map<string, Set<string>>;
  /** Category folder -> word name -> set of frequencies present. */
  categories: Map<string, Map<string, Set<string>>>;
}

const newVocoderTalker = (): VocoderTalkerContent => ({
  words: new Map(),
  categories: new Map(),
});

const ensureVocoderCategory = (
  talker: VocoderTalkerContent,
  category: string,
): Map<string, Set<string>> => {
  if (!talker.categories.has(category))
    talker.categories.set(category, new Map());
  return talker.categories.get(category)!;
};

const addVocoderFrequency = (
  byWord: Map<string, Set<string>>,
  word: string,
  frequency: string,
) => {
  if (!byWord.has(word)) byWord.set(word, new Set());
  byWord.get(word)!.add(frequency);
};

const readVocoderTalkers = async (
  folder: any,
): Promise<Map<string, VocoderTalkerContent>> => {
  const zip = new JSZip();
  const loaded = await zip.loadAsync(folder.file, { base64: true });
  const talkers = new Map<string, VocoderTalkerContent>();
  const ensureTalker = (name: string): VocoderTalkerContent => {
    if (!talkers.has(name)) talkers.set(name, newVocoderTalker());
    return talkers.get(name)!;
  };
  for (const [rawName, entry] of Object.entries(loaded.files)) {
    const parsed = parseVocoderZipEntry(rawName, (entry as any).dir);
    if (!parsed) continue;
    const talker = ensureTalker(parsed.talker);
    if (parsed.kind === "directory") {
      if (parsed.category) ensureVocoderCategory(talker, parsed.category);
      continue;
    }
    const byWord =
      parsed.category !== undefined
        ? ensureVocoderCategory(talker, parsed.category)
        : talker.words;
    addVocoderFrequency(byWord, parsed.word, parsed.frequency);
  }
  return talkers;
};

interface VocoderFolderInspection {
  folderName: string;
  parameter: string;
  talkers: Map<string, VocoderTalkerContent>;
  alerts: Alert[];
}

const inspectVocoderFolder = async (
  folder: any,
): Promise<VocoderFolderInspection> => {
  const folderName = folder.name?.name ?? String(folder.name ?? "");
  const parameter = folder.parameter;
  let talkers: Map<string, VocoderTalkerContent>;
  try {
    talkers = await readVocoderTalkers(folder);
  } catch {
    talkers = new Map();
  }
  if (talkers.size === 0)
    return {
      folderName,
      parameter,
      talkers,
      alerts: [VOCODER_FOLDER_INVALID_STRUCTURE(folderName, parameter)],
    };
  const alerts: Alert[] = [];

  const phrase = resolveVocoderPhrase(
    folder.phrase,
    parameter === "maskerSoundFolder"
      ? VOCODER_MASKER_PHRASE
      : VOCODER_TARGET_PHRASE,
  );
  const requiredWords = phrase.filter((entry) => !entry.startsWith("#"));
  const requiredCategories = vocoderPhraseCategories(phrase);
  const issues: { talker: string; item: string; requirement: string }[] = [];
  const requiredFrequencies = ["hi", "lo"];
  const frequencyRequirement = (freqs: Set<string> | undefined) => {
    const missing = requiredFrequencies.filter((f) => !freqs?.has(f));
    if (missing.length === 0) return null;
    if (missing.length === requiredFrequencies.length)
      return "is missing (needs both .hi and .lo audio files)";
    return `is missing the ${missing
      .map((f) => `.${f}`)
      .join(" and ")} audio file`;
  };

  for (const [talkerName, content] of talkers) {
    for (const word of requiredWords) {
      const requirement = frequencyRequirement(content.words.get(word));
      if (requirement)
        issues.push({ talker: talkerName, item: `word ${word}`, requirement });
    }
    for (const category of requiredCategories) {
      const words = content.categories.get(category);
      if (!words || words.size === 0) {
        issues.push({
          talker: talkerName,
          item: `category ${category}`,
          requirement: "is missing or has no word files",
        });
        continue;
      }
      for (const [wordName, freqs] of words) {
        const requirement = frequencyRequirement(freqs);
        if (requirement)
          issues.push({
            talker: talkerName,
            item: `category ${category}/${wordName}`,
            requirement,
          });
      }
    }
  }

  if (issues.length)
    alerts.push(
      VOCODER_FOLDER_MISSING_PHRASE_CONTENT({ folderName, parameter, issues }),
    );
  return { folderName, parameter, talkers, alerts };
};

export const folderStructureCheckVocoderPhrase = async (
  folder: any,
): Promise<Alert[]> => (await inspectVocoderFolder(folder)).alerts;

const checkVocoderConditionPairs = (
  conditions: VocoderConditionPair[],
  inspections: Map<string, VocoderFolderInspection>,
): Alert[] => {
  const alerts: Alert[] = [];
  const seen = new Set<string>();

  for (const condition of conditions) {
    if (condition.targetKind !== "vocoderPhrase") continue;
    const targetFolder = condition.targetSoundFolder;
    const maskerFolder = condition.maskerSoundFolder;
    if (!targetFolder || !maskerFolder) continue;
    const targetInspection = inspections.get(
      folderStructureRequestKey({
        parameter: "targetSoundFolder",
        folderName: targetFolder,
        targetKind: "vocoderPhrase",
        phrase: condition.targetSoundPhrase,
      }),
    );
    const maskerInspection = inspections.get(
      folderStructureRequestKey({
        parameter: "maskerSoundFolder",
        folderName: maskerFolder,
        targetKind: "vocoderPhrase",
        phrase: condition.maskerSoundPhrase,
      }),
    );
    if (!targetInspection || !maskerInspection) continue;
    const targetTalkers = targetInspection.talkers;
    const maskerTalkers = maskerInspection.talkers;
    if (targetTalkers.size === 0 || maskerTalkers.size === 0) continue;
    const targetNames = [...targetTalkers.keys()];
    const maskerNames = [...maskerTalkers.keys()];

    if (maskerNames.length === 1 && targetTalkers.has(maskerNames[0])) {
      const key = JSON.stringify([
        "talker",
        targetFolder,
        maskerFolder,
        maskerNames[0],
      ]);
      if (!seen.has(key)) {
        seen.add(key);
        alerts.push(
          VOCODER_TALKER_COLLISION({
            targetSoundFolder: targetFolder,
            maskerSoundFolder: maskerFolder,
            talker: maskerNames[0],
          }),
        );
      }
    }

    const targetPhrase = resolveVocoderPhrase(
      condition.targetSoundPhrase,
      VOCODER_TARGET_PHRASE,
    );
    const maskerPhrase = resolveVocoderPhrase(
      condition.maskerSoundPhrase,
      VOCODER_MASKER_PHRASE,
    );
    if (targetPhrase.length !== maskerPhrase.length) continue;
    for (const targetName of targetNames) {
      const targetTalker = targetTalkers.get(targetName)!;
      for (const maskerName of maskerNames) {
        if (maskerName === targetName) continue;
        const maskerTalker = maskerTalkers.get(maskerName)!;
        for (let index = 0; index < targetPhrase.length; index++) {
          const targetToken = targetPhrase[index];
          const maskerToken = maskerPhrase[index];
          const targetCategoryWords = targetToken.startsWith("#")
            ? [
                ...(targetTalker.categories.get(targetToken.slice(1))?.keys() ??
                  []),
              ]
            : [];
          const maskerCategoryWords = maskerToken.startsWith("#")
            ? [
                ...(maskerTalker.categories.get(maskerToken.slice(1))?.keys() ??
                  []),
              ]
            : [];
          if (
            (targetToken.startsWith("#") && targetCategoryWords.length === 0) ||
            (maskerToken.startsWith("#") && maskerCategoryWords.length === 0)
          )
            continue; // Missing-content validation reports this.
          const options = vocoderWordPairOptions(
            targetToken,
            maskerToken,
            targetCategoryWords,
            maskerCategoryWords,
          );
          if (options.length > 0) continue;
          const key = JSON.stringify([
            targetFolder,
            maskerFolder,
            targetName,
            maskerName,
            index,
            targetToken,
            maskerToken,
          ]);
          if (seen.has(key)) continue;
          seen.add(key);
          alerts.push(
            VOCODER_WORD_PAIR_COLLISION({
              targetSoundFolder: targetFolder,
              maskerSoundFolder: maskerFolder,
              targetTalker: targetName,
              maskerTalker: maskerName,
              position: index + 1,
              targetToken,
              maskerToken,
              targetWords: targetToken.startsWith("#")
                ? targetCategoryWords
                : [targetToken],
              maskerWords: maskerToken.startsWith("#")
                ? maskerCategoryWords
                : [maskerToken],
            }),
          );
        }
      }
    }
  }
  return alerts;
};

export const verifyFileNameExtension = (name: string) =>
  hasVocoderAudioExtension(name);

export const encodeGitlabFilePath = (filePath: string): string => {
  let res = "";
  for (let i = 0; i < filePath.length; i++) {
    let c = filePath[i];
    if (c == "/") c = "%2F";
    else if (c == ".") c = "%2E";
    res = res + c;
  }

  return res;
};

const processPath = (path: string): string => {
  return encodeGitlabFilePath(`folders/${path}`);
};

function base64ToBuffer(str: any) {
  str = window.atob(str); // creates a ASCII string
  var buffer = new ArrayBuffer(str.length),
    view = new Uint8Array(buffer);
  for (var i = 0; i < str.length; i++) {
    view[i] = str.charCodeAt(i);
  }
  return buffer;
}
