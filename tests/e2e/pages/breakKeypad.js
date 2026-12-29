import { initGlossary } from "/parameters/glossaryRegistry.ts";
import { glossaryData } from "/preprocess/glossary-loader.ts";
import { createRuntimeParamReader } from "/parameters/paramReader.ts";
import { mountParticipantApp } from "/src/app/bootstrap.tsx";
import { createParticipantUI } from "/src/engine/participantUI.ts";
import { showReactBreak } from "/src/features/break/showReactBreak.tsx";
import { preparePopup } from "/components/popup.js";
import { getResponseType } from "/components/response.js";
import { blockInteractionInput } from "/components/interaction/inputGate.ts";
import { ConnectionManager } from "/components/connectAPeer.js";
import { KeypadHandler } from "/components/keypad.js";
import { readi18nPhrases } from "/components/readPhrases.js";
import { rc, status, _key_resp_allKeys } from "/components/global.js";

// The real phone and desktop bundles share a local RTC data channel.
// No external signalling, physical phone, calibration or scheduler is involved.
async function connectPhone(reader) {
  const iframe = document.createElement("iframe");
  iframe.id = "phone";
  iframe.width = "390";
  iframe.height = "640";
  iframe.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647";
  document.body.append(iframe);
  const phone = iframe.contentWindow;
  phone.document.body.innerHTML = '<main id="target"></main>';
  phone.HTMLMediaElement.prototype.play = async () => {};
  phone.phoneApp = {
    registerSubmodule: (peer) => {
      phone.keypad = peer;
    },
  };
  const script = phone.document.createElement("script");
  script.src = document
    .getElementById("virtual-keypad-peer")
    .src.replace("ExperimentPeer.js", "PhonePeer.js");
  await new Promise((resolve, reject) => {
    script.onload = resolve;
    script.onerror = reject;
    phone.document.head.append(script);
  });

  const desktop = new RTCPeerConnection();
  const mobile = new RTCPeerConnection();
  // Wait for the candidate list before sending the offer or answer.
  async function describe(local, remote, description) {
    await local.setLocalDescription(description);
    if (local.iceGatheringState !== "complete") {
      await new Promise((resolve) => {
        local.onicegatheringstatechange = () => {
          if (local.iceGatheringState === "complete") resolve();
        };
      });
    }
    await remote.setRemoteDescription(local.localDescription);
  }
  const channel = desktop.createDataChannel("keypad");
  ConnectionManager.handler = {
    peer: { id: "local" },
    send: (data) => channel.send(JSON.stringify(data)),
  };
  const keypad = new KeypadHandler(reader);
  const received = [];
  channel.onmessage = (event) => {
    const message = JSON.parse(event.data);
    keypad.onMessage(message);
    if (message.message === "Keypress") received.push(message.response);
  };
  mobile.ondatachannel = ({ channel }) => {
    phone.keypad.register({
      send: (data) => channel.send(JSON.stringify(data)),
    });
    channel.onmessage = (e) => phone.keypad.onMessage(JSON.parse(e.data));
    channel.send(JSON.stringify({ type: "handshake", message: "Handshake" }));
  };
  await describe(desktop, mobile, await desktop.createOffer());
  await describe(mobile, desktop, await mobile.createAnswer());
  return { keypad, received };
}

export async function openKeypadStudy() {
  initGlossary(glossaryData);
  const reader = await new Promise((resolve) =>
    createRuntimeParamReader(resolve),
  );
  status.block = 3;
  status.block_condition = "3_1";
  const language = rc.language.value;
  preparePopup(language, "device");
  const ui = createParticipantUI(
    "device",
    mountParticipantApp(document.getElementById("participant-ui-root")),
    { breakScreen: showReactBreak },
  );
  const { keypad, received } = await connectPhone(reader);
  const read = (key) => reader.read(key, status.block_condition);
  const responseType = getResponseType(
    read("responseClickedBool"),
    read("responseTypedBool"),
    keypad.inUse(status.block_condition),
    false,
    false,
    false,
  );
  const request = {
    title: readi18nPhrases("T_takeABreakPopup", language),
    subText: readi18nPhrases("T_RETURN", language),
    language,
    keypad,
    responseType,
    minimumDurationMs: read("takeABreakMinimumDurationSec") * 1000,
  };
  const outcomes = [];
  const settle = (result) => outcomes.push(result.kind);
  let resume;
  window.keypadStudy = {
    received,
    outcomes,
    start() {
      ui.showBreak(request).then(settle);
    },
    pause() {
      resume = blockInteractionInput();
    },
    restart() {
      resume();
      ui.restartBlock();
      this.start();
    },
    summary() {
      ui.showBlockSummary({ ...request, title: "Summary" }).then(settle);
    },
    restoreTrial: () =>
      keypad.update(["a", "b"], "sans-serif", status.block_condition, true),
    trialKeys: () => _key_resp_allKeys.current.map((key) => key.name),
  };
  return {
    responseType,
    label: readi18nPhrases("T_RETURN", language).toUpperCase(),
  };
}
