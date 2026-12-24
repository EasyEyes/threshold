import { random } from "./rng";
import { interactionInputIsBlocked } from "./interaction/inputGate";
import { onStudyTermination } from "./interaction/termination";
import { renderPhraseMarkdown } from "./markdownInline";
import mergeBuffers from "merge-audio-buffers";
import { soundCalibrationResults } from "./global";
import {
  calculateDBFromRMS,
  getGainValue,
  getMaxValueOfAbsoluteValueOfBuffer,
} from "./soundTest";
import {
  adjustSoundDbSPL,
  audioCtx,
  loadVocoderPhraseSoundFiles,
  setWaveFormToZeroDbSPL,
} from "./soundUtils";
import {
  VOCODER_TARGET_DISPLAY,
  escapeVocoderMarkdownLiteral,
  validateVocoderPhrase,
  vocoderWordPairOptions,
} from "./vocoderPhraseScript.ts";

var targetList = {};
var maskerList = {};
var whiteNoise;
var whiteNoiseData;

export const initVocoderPhraseSoundFiles = async (trialsConditions) => {
  const blockFiles = await loadVocoderPhraseSoundFiles(trialsConditions);
  // return new Promise(async (resolve) => {
  targetList = blockFiles["target"];
  maskerList = blockFiles["maskerList"];
  // console.log(Object.keys(targetList));
  // console.log(Object.keys(maskerList));
  // console.log( targetList["1_1"]);
  // console.log("maskerList", maskerList);
  //   resolve({targetList:targetList,maskerList:maskerList});
  // });
  return {
    targetList: blockFiles["target"],
    maskerList: blockFiles["maskerList"],
  };
};

export const getVocoderPhraseTrialData = async (
  targetPhrase,
  maskerPhrase,
  blockCondition,
  targetVolumeDbSPLFromQuest = 10,
  whiteNoiseLevel = 40,
  soundGainDBSPL = 0,
  maskerVolumeDbSPL = 10,
  numberOfChannels = 9,
) => {
  const phraseError = (param, problems) => {
    const problem = problems[0];
    const detail =
      problem.kind === "empty-phrase"
        ? "it contains no audio words"
        : problem.kind === "no-category"
        ? "it must include at least one #Category response column"
        : problem.kind === "empty-category"
        ? "it contains a bare # with no category name"
        : `category #${problem.name} is repeated`;
    return new Error(
      `Invalid vocoder ${param} for condition "${blockCondition}": ${detail}.`,
    );
  };
  const targetPhraseProblems = validateVocoderPhrase(targetPhrase, {
    requireCategory: true,
  });
  if (targetPhraseProblems.length)
    throw phraseError("targetSoundPhrase", targetPhraseProblems);
  const maskerPhraseProblems = validateVocoderPhrase(maskerPhrase, {
    requireCategory: false,
  });
  if (maskerPhraseProblems.length)
    throw phraseError("maskerSoundPhrase", maskerPhraseProblems);
  if (targetPhrase.length !== maskerPhrase.length)
    throw new Error(
      `Invalid vocoder phrases for condition "${blockCondition}": targetSoundPhrase and maskerSoundPhrase must contain the same number of words for temporal alignment.`,
    );
  // A block whose targetSoundFolder yielded no talker files has no stimuli:
  // fail once with the condition name instead of indexing undefined.
  const conditionTargets = targetList[blockCondition];
  const targetKeys = conditionTargets ? Object.keys(conditionTargets) : [];
  if (targetKeys.length === 0)
    throw new Error(
      `No vocoder target sounds for condition "${blockCondition}": targetSoundFolder must name a zip archive of wav or aac files.`,
    );
  const channelCount = Number(numberOfChannels);
  if (!Number.isInteger(channelCount) || channelCount < 1 || channelCount > 16)
    throw new Error(
      `Invalid vocoder targetSoundChannels for condition "${blockCondition}": expected a whole number from 1 to 16, got ${numberOfChannels}.`,
    );
  //populate target and masker channel indices
  var targetChannels = populateTargetIndices(channelCount);
  var maskerChannels = populateMaskerIndices(targetChannels);
  const maskerKeys = Object.keys(maskerList[blockCondition] || {});
  if (maskerKeys.length === 0)
    throw new Error(
      `No vocoder masker sounds for condition "${blockCondition}": maskerSoundFolder must name a zip archive of wav or aac files.`,
    );
  const {
    targetSentenceAudio,
    maskerSentenceAudio,
    categoriesChosen,
    allCategories,
  } = getVocoderSentencePairAudio(
    targetKeys,
    maskerKeys,
    targetPhrase,
    maskerPhrase,
    targetChannels,
    maskerChannels,
    conditionTargets,
    maskerList[blockCondition],
    blockCondition,
  );
  // align target and masker audio buffers
  const { targetAudioBuffersAligned, maskerAudioBuffersAligned } =
    alignTargetAndMaskerAudioBuffers(targetSentenceAudio, maskerSentenceAudio);

  const targetAudio = combineAudioBuffers(targetAudioBuffersAligned, audioCtx);
  const maskerAudio = combineAudioBuffers(maskerAudioBuffersAligned, audioCtx);
  const targetAudioData = targetAudio.getChannelData(0);
  const maskerAudioData = maskerAudio.getChannelData(0);
  //add white noise
  const whiteNoise = audioCtx.createBuffer(
    1,
    targetAudio.length,
    audioCtx.sampleRate,
  );
  var whiteNoiseData = whiteNoise.getChannelData(0);
  for (var i = 0; i < whiteNoiseData.length; i++) {
    whiteNoiseData[i] = random("audio") * 2 - 1;
  }

  setWaveFormToZeroDbSPL(targetAudioData);
  setWaveFormToZeroDbSPL(maskerAudioData);
  setWaveFormToZeroDbSPL(whiteNoiseData);
  // check noise and masker levels
  const noiseDB = whiteNoiseLevel - soundGainDBSPL;
  const noiseMaxOverRms =
    getMaxValueOfAbsoluteValueOfBuffer(whiteNoiseData) / 1;
  const noiseGain = getGainValue(noiseDB);

  if (noiseMaxOverRms * noiseGain > 1) {
    // throw "The noise level given is too high to play without distortion";
  }
  const maskerMaxOverRms =
    getMaxValueOfAbsoluteValueOfBuffer(maskerAudioData) / 1;
  const maskerDB = maskerVolumeDbSPL - soundGainDBSPL;
  const maskerGain = getGainValue(maskerDB);
  if (maskerMaxOverRms * maskerGain > 1) {
    // throw "The masker level given is too high to play without distortion";
  }
  if (maskerMaxOverRms * maskerGain + noiseMaxOverRms * noiseGain > 1) {
    // throw "The masker and noise levels given are too high to play together without distortion";
  }

  //adjust masker volume and white noise volumes
  adjustSoundDbSPL(whiteNoiseData, noiseDB);
  adjustSoundDbSPL(maskerAudioData, maskerDB);

  // adjust target volume
  // const parameters = soundCalibrationResults.current.parameters;
  const correctedValuesForTarget =
    getCorrectedInDbAndSoundDBSPLForVocoderPhrase(
      targetVolumeDbSPLFromQuest,
      soundGainDBSPL,
      targetAudioData,
      1 - maskerMaxOverRms * maskerGain - noiseMaxOverRms * noiseGain,
    );

  adjustSoundDbSPL(targetAudioData, correctedValuesForTarget.inDB);

  return {
    trialSound: maskerChannels.length
      ? mergeBuffers([targetAudio, maskerAudio, whiteNoise], audioCtx)
      : mergeBuffers([targetAudio, whiteNoise], audioCtx),
    categoriesChosen: categoriesChosen,
    allCategories: allCategories,
    targetVolumeDbSPL: correctedValuesForTarget.correctedSoundDBSPL,
  };
};

export const getCorrectedInDbAndSoundDBSPLForVocoderPhrase = (
  soundDBSPL,
  soundGain,
  audioData,
  targetCeiling,
) => {
  const targetMaxOverRms = getMaxValueOfAbsoluteValueOfBuffer(audioData) / 1;

  const targetDB = soundDBSPL - soundGain;
  const targetGain = getGainValue(targetDB);

  const inDB =
    targetMaxOverRms * targetGain > targetCeiling
      ? calculateDBFromRMS(targetCeiling / targetMaxOverRms)
      : targetDB;
  const correctedSoundDBSPL = soundGain + inDB;
  return { inDB, correctedSoundDBSPL };
};

//TODO
const mergeAudioBuffersWithMergerNode = (audioBuffer) => {
  // const merger = audioCtx.createChannelMerger(audioBuffer.numberOfChannels);
  // const splitter = audioCtx.createChannelSplitter(audioBuffer.numberOfChannels);
  // const source = audioCtx.createBufferSource();
  // console.log("merging.....")
  // source.buffer = audioBuffer;
  // source.connect(splitter);
  // for (var i=0; i<audioBuffer.numberOfChannels; i++){
  //   // console.log(audioBuffer.getChannelData(i).length);
  //     splitter.connect(merger, 0, i);
  // }
  // // merger.connect(audioCtx.destination);
  // // source.start();
  // console.log("merger", merger);
  // return merger;
  // const dest =
};

const mergeChannelsByAdding = (audioBuffers) => {
  const newAudioBuffers = [];
  // for(var i=0;i<audioBuffers.length;i++){
  //   // console.log("audioBuffer", audioBuffer);
  // const newAudioBuffer = audioCtx.createBuffer(1, audioBuffers[i].length, audioCtx.sampleRate);
  // const newChannel = newAudioBuffer.getChannelData(0);
  // // console.log("newChannel", newChannel);
  // for (var j=0;j<audioBuffers[i].numberOfChannels;j++){
  //   const channel = audioBuffers[i].getChannelData(j);
  //   // console.log("channel", channel);
  //   for (var k=0;k<channel.length;k++){
  //     newChannel[k] += channel[k];
  //   }
  //   // console.log("newChannel", newChannel);
  // }

  // newAudioBuffers.push(newAudioBuffer);

  // }

  audioBuffers.forEach((audioBuffer) => {
    const newAudioBuffer = audioCtx.createBuffer(
      1,
      audioBuffer.length,
      audioCtx.sampleRate,
    );
    const newChannel = newAudioBuffer.getChannelData(0);
    for (var j = 0; j < audioBuffer.numberOfChannels; j++) {
      const channel = audioBuffer.getChannelData(j);
      for (var k = 0; k < channel.length; k++) {
        newChannel[k] += channel[k];
      }
    }
    newAudioBuffers.push(newAudioBuffer);
  });

  // console.log("newAudioBuffers", newAudioBuffers);
  return newAudioBuffers;
};

const alignTargetAndMaskerAudioBuffers = (
  targetAudioBuffers,
  maskerAudioBuffers,
) => {
  return {
    targetAudioBuffersAligned: targetAudioBuffers,
    maskerAudioBuffersAligned: maskerAudioBuffers,
  };
  const targetAudioBuffersAligned = [];
  const maskerAudioBuffersAligned = [];
  for (var i = 0; i < targetAudioBuffers.length; i++) {
    const targetAudioBuffer = targetAudioBuffers[i];
    const maskerAudioBuffer = maskerAudioBuffers[i];
    const aligned = compareAndPadZerosAtBothEnds(
      targetAudioBuffer.getChannelData(0),
      maskerAudioBuffer.getChannelData(0),
    );
    targetAudioBuffer.copyToChannel(aligned[0], 0);
    maskerAudioBuffer.copyToChannel(aligned[1], 0);
    targetAudioBuffersAligned.push(targetAudioBuffer);
    maskerAudioBuffersAligned.push(maskerAudioBuffer);
  }
  return {
    targetAudioBuffersAligned: targetAudioBuffersAligned,
    maskerAudioBuffersAligned: targetAudioBuffersAligned,
  };
};

const compareAndPadZerosAtBothEnds = (targetArray, maskerArray) => {
  if (targetArray.length == maskerArray.length) {
    return [targetArray, maskerArray];
  } else if (targetArray.length > maskerArray.length) {
    return [targetArray, padZeros(maskerArray, targetArray.length)];
  } else return [padZeros(targetArray, maskerArray.length), maskerArray];
};

const padZeros = (arr, arr1Length) => {
  const diff = arr1Length - arr.length;
  const leftSize = Math.floor(diff / 2);
  const rightSize = diff - leftSize;

  const left = Array(leftSize).fill(0);
  const right = Array(rightSize).fill(0);
  const data = Array.prototype.slice.call(arr);
  const result = left.concat(data, right);
  const resultFloatArray = new Float32Array(result);
  return resultFloatArray;
};

const combineAudioBuffers = (audioBuffers, context) => {
  var length = 0;
  audioBuffers.map((buffer) => (length += buffer.length));
  var numberOfChannels = audioBuffers[0].numberOfChannels;
  var tmp = context.createBuffer(
    numberOfChannels,
    length,
    audioBuffers[0].sampleRate,
  );
  for (var i = 0; i < numberOfChannels; i++) {
    var channel = tmp.getChannelData(i);
    var tmpIdx = 0;
    audioBuffers.map((buffer) => {
      channel.set(buffer.getChannelData(i), tmpIdx);
      tmpIdx += buffer.length;
    });
  }
  return tmp;
};
//populate array with 9 random numbers from 0 to 15
const populateTargetIndices = (numberOfChannels = 9) => {
  var targetChannels = [...Array(numberOfChannels)];
  targetChannels.forEach((elem, ind, arr) => {
    var val = Math.floor(random("stimuli") * 16);
    while (targetChannels.includes(val))
      val = Math.floor(random("stimuli") * 16);
    arr[ind] = val;
  });

  return targetChannels.sort();
};

//populate array with the remaining 7 numbers  from 0 to 15
const populateMaskerIndices = (targetChannels) => {
  var maskerChannels = [];
  for (var i = 0; i < 16; i++) {
    if (!targetChannels.includes(i)) maskerChannels.push(i);
  }
  return maskerChannels.sort();
};

//select random channels from the audio buffer
const getTrialAudioBuffer = (channelIndices, audioData, audioContext) => {
  var trialBuffer = audioContext.createBuffer(
    channelIndices.length,
    audioData["hi"].length,
    audioData["hi"].sampleRate,
  );
  for (var i = 0; i < channelIndices.length; i++) {
    var channelData = new Float32Array(audioData["hi"].length);
    if (channelIndices[i] < 8) {
      audioData["lo"].copyFromChannel(channelData, channelIndices[i]);
      trialBuffer.copyToChannel(channelData, i);
    } else {
      audioData["hi"].copyFromChannel(channelData, channelIndices[i] - 8);
      trialBuffer.copyToChannel(channelData, i);
    }
  }
  return trialBuffer;
};

const getTrialAudioBufferNewImplementation = (
  channelIndices,
  audioData,
  audioContext,
) => {
  if (!audioData || !audioData["hi"] || !audioData["lo"])
    throw new Error(
      "Vocoder sound file is missing its .hi or .lo audio channel.",
    );
  const newAudioBuffer = audioContext.createBuffer(
    1,
    audioData["hi"].length,
    audioData["hi"].sampleRate,
  );
  const newChannel = newAudioBuffer.getChannelData(0);

  channelIndices.forEach((channelIndex) => {
    const channelData = new Float32Array(audioData["hi"].length);
    if (channelIndex < 8) {
      audioData["lo"].copyFromChannel(channelData, channelIndex);
    } else {
      audioData["hi"].copyFromChannel(channelData, channelIndex - 8);
    }
    for (var i = 0; i < channelData.length; i++) {
      newChannel[i] += channelData[i];
    }
  });
  return newAudioBuffer;
};

const getVocoderSentencePairAudio = (
  targetKeys,
  maskerKeys,
  targetPhrase,
  maskerPhrase,
  targetChannels,
  maskerChannels,
  targetList_,
  maskerList_,
  blockCondition,
) => {
  const targetTalker =
    targetKeys[Math.floor(random("stimuli") * targetKeys.length)];
  const maskerTalkerCandidates = maskerKeys.filter(
    (name) => name !== targetTalker,
  );
  if (maskerTalkerCandidates.length === 0)
    throw new Error(
      `No vocoder masker sounds for condition "${blockCondition}": target talker "${targetTalker}" has no different masker talker available.`,
    );
  const maskerTalker =
    maskerTalkerCandidates[
      Math.floor(random("stimuli") * maskerTalkerCandidates.length)
    ];
  const targetTalkerData = targetList_[targetTalker];
  const maskerTalkerData = maskerList_[maskerTalker];
  if (!targetTalkerData)
    throw new Error(
      `No vocoder target sounds for condition "${blockCondition}": talker "${targetTalker}" has no sound files.`,
    );
  if (!maskerTalkerData)
    throw new Error(
      `No vocoder masker sounds for condition "${blockCondition}": talker "${maskerTalker}" has no sound files.`,
    );

  const categoryWords = (side, talker, talkerData, token) => {
    const category = token.slice(1);
    const categoryData = talkerData.categories?.[category];
    const words = Object.keys(categoryData || {});
    if (words.length === 0)
      throw new Error(
        `No vocoder ${side} sounds for condition "${blockCondition}": talker "${talker}" is missing the "${category}" category.`,
      );
    return words;
  };
  const wordAudio = (side, talker, talkerData, token, word) => {
    const audio = token.startsWith("#")
      ? talkerData.categories?.[token.slice(1)]?.[word]
      : talkerData.words?.[word];
    if (!audio)
      throw new Error(
        `No vocoder ${side} sounds for condition "${blockCondition}": talker "${talker}" is missing the word "${word}".`,
      );
    return audio;
  };

  const targetSentenceAudio = [];
  const maskerSentenceAudio = [];
  const categoriesChosen = Object.create(null);
  const allCategories = Object.create(null);
  targetPhrase.forEach((targetToken, index) => {
    const maskerToken = maskerPhrase[index];
    const targetCategoryWords = targetToken.startsWith("#")
      ? categoryWords("target", targetTalker, targetTalkerData, targetToken)
      : [];
    const maskerCategoryWords = maskerToken.startsWith("#")
      ? categoryWords("masker", maskerTalker, maskerTalkerData, maskerToken)
      : [];
    const options = vocoderWordPairOptions(
      targetToken,
      maskerToken,
      targetCategoryWords,
      maskerCategoryWords,
    );
    if (options.length === 0)
      throw new Error(
        `No vocoder word pair for condition "${blockCondition}", position ${
          index + 1
        }: target "${targetToken}" and masker "${maskerToken}" have no different words available.`,
      );
    const targetOptions = [...new Set(options.map((option) => option.target))];
    const target =
      targetOptions[Math.floor(random("stimuli") * targetOptions.length)];
    const maskerOptions = options
      .filter((option) => option.target === target)
      .map((option) => option.masker);
    const masker =
      maskerOptions[Math.floor(random("stimuli") * maskerOptions.length)];

    if (targetToken.startsWith("#")) {
      const category = targetToken.slice(1);
      allCategories[category] = targetCategoryWords;
      categoriesChosen[category] = target;
    }
    targetSentenceAudio.push(
      getTrialAudioBufferNewImplementation(
        targetChannels,
        wordAudio(
          "target",
          targetTalker,
          targetTalkerData,
          targetToken,
          target,
        ),
        audioCtx,
      ),
    );
    maskerSentenceAudio.push(
      getTrialAudioBufferNewImplementation(
        maskerChannels,
        wordAudio(
          "masker",
          maskerTalker,
          maskerTalkerData,
          maskerToken,
          masker,
        ),
        audioCtx,
      ),
    );
  });
  return {
    targetSentenceAudio,
    maskerSentenceAudio,
    categoriesChosen,
    allCategories,
  };
};

// The same register is reused across trials. Only its current grid owns it.
const activeGrids = new WeakMap();

export const vocoderPhraseSetupClickableCategory = (
  categories,
  responseRegister,
  displayPhrase = VOCODER_TARGET_DISPLAY,
) => {
  vocoderPhraseRemoveClickableCategory(responseRegister);
  const responseScreen = document.createElement("div");
  responseScreen.id = "responseScreen";
  responseScreen.classList.add("responseScreen");

  const phrase = document.createElement("div");
  phrase.classList.add("vocoder-phrase-header");
  phrase.id = "vocoder-phrase-header";
  phrase.innerHTML = renderPhraseMarkdown(displayPhrase);

  responseScreen.appendChild(phrase);

  const container = document.createElement("div");
  container.classList.add("vocoder-phrase-clickable-category");
  container.id = "vocoder-phrase-clickable-category";
  responseScreen.appendChild(container);

  const allCategories = categories["all"]; //all categories
  const chosenCategory = categories["chosen"]; //chosen categories

  const categoryKeys = Object.keys(allCategories);
  const categoryLength = categoryKeys.length;
  const response = Object.create(null);
  categoryKeys.forEach((elem, ind, arr) => {
    const categoryContainer = document.createElement("div");
    categoryContainer.classList.add("vocoder-phrase-category-container");
    categoryContainer.id = "vocoder-phrase-category-container";
    categoryContainer.style.marginLeft = "10vw";

    const categoryTitle = document.createElement("div");
    categoryTitle.classList.add("vocoder-phrase-category-title");
    categoryTitle.id = "vocoder-phrase-category-title";
    categoryTitle.innerHTML = renderPhraseMarkdown(
      escapeVocoderMarkdownLiteral(String(elem)),
    );

    const categoryList = document.createElement("div");
    categoryList.classList.add("vocoder-phrase-category-list");
    categoryList.id = "vocoder-phrase-category-list";
    categoryList.style.display = "flex";
    categoryList.style.flexDirection = "column";

    allCategories[elem].forEach((elem2, ind2, arr2) => {
      const categoryItem = document.createElement("div");
      categoryItem.className = "vocoder-phrase-category-item";
      categoryItem.dataset.value = String(elem2);
      categoryItem.innerHTML = renderPhraseMarkdown(
        escapeVocoderMarkdownLiteral(String(elem2)),
      );
      categoryItem.onclick = () => {
        if (
          activeGrids.get(responseRegister) !== dispose ||
          interactionInputIsBlocked()
        )
          return;
        response[elem] = elem2;

        let headerText = displayPhrase;
        for (const [category, selected] of Object.entries(response)) {
          const placeholder = `{${escapeVocoderMarkdownLiteral(category)}}`;
          const label = escapeVocoderMarkdownLiteral(String(selected));
          headerText = headerText.split(placeholder).join(label);
        }
        phrase.innerHTML = renderPhraseMarkdown(headerText);
        const items = categoryList.children;
        for (let i = 0; i < items.length; i++) {
          if (items[i].dataset.value === String(elem2)) {
            items[i].classList.add("vocoder-phrase-item-selected");
          } else {
            items[i].classList.remove("vocoder-phrase-item-selected");
          }
        }
        const responseKeys = Object.keys(response);
        const responseToRecord = [];
        if (responseKeys.length === categoryLength) {
          responseRegister.clickTime.push(performance.now());
          responseKeys.map((responseKey) => {
            responseToRecord.push(responseKey + "_" + response[responseKey]);
          });
          // console.log("responseToRecord", responseToRecord);
          responseRegister.current = responseToRecord;
        }
      };
      categoryList.appendChild(categoryItem);
    });

    categoryContainer.appendChild(categoryTitle);
    categoryContainer.appendChild(categoryList);
    container.appendChild(categoryContainer);
  });

  const dispose = () => {
    if (activeGrids.get(responseRegister) !== dispose) return;
    activeGrids.delete(responseRegister);
    unregister();
    responseScreen.remove();
    responseRegister.current = [];
    responseRegister.onsetTime = 0;
    responseRegister.clickTime = [];
  };
  const unregister = onStudyTermination(dispose);
  activeGrids.set(responseRegister, dispose);
  document.body.appendChild(responseScreen);
};

export const vocoderPhraseRemoveClickableCategory = (responseRegister) => {
  activeGrids.get(responseRegister)?.();
};
