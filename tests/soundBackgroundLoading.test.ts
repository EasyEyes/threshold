/** Required soundBackground media must load directly and fail before trials. */
import JSZip from "jszip";
import { preloadSoundBackgrounds } from "../components/soundBackground";
import { fetchMedia } from "../components/mediaPreload";
import { audioCtx } from "../components/soundUtils";

jest.mock("../components/mediaPreload.js", () => ({ fetchMedia: jest.fn() }));
jest.mock("../components/soundUtils.js", () => ({
  audioCtx: { decodeAudioData: jest.fn() },
  adjustSoundDbSPL: jest.fn(),
  setWaveFormToZeroDbSPL: jest.fn(),
}));
jest.mock("../components/global.js", () => ({
  soundGainDBSPL: { current: 80 },
  status: { block_condition: "1_1" },
}));
jest.mock("../parameters/paramReader.ts", () => ({
  paramReader: { read: jest.fn() },
}));

const readerFor = (value: string) => ({ read: jest.fn(() => [value]) });
const responseOf = (contents: Blob | Uint8Array) =>
  new Response(contents as any);

describe("preloadSoundBackgrounds", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (audioCtx.decodeAudioData as jest.Mock).mockImplementation(
      async (bytes) => ({
        bytes,
      }),
    );
    jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("loads a bare filename directly from sounds/", async () => {
    (fetchMedia as jest.Mock).mockResolvedValue(
      responseOf(new Uint8Array([1, 2, 3])),
    );

    await preloadSoundBackgrounds(readerFor("siren.wav") as any);

    expect(fetchMedia).toHaveBeenCalledWith("sounds/siren.wav");
    expect(audioCtx.decodeAudioData).toHaveBeenCalledTimes(1);
  });

  it("rejects when required loose audio cannot be decoded", async () => {
    (fetchMedia as jest.Mock).mockResolvedValue(
      responseOf(new Uint8Array([4, 5, 6])),
    );
    (audioCtx.decodeAudioData as jest.Mock).mockRejectedValue(
      new Error("unsupported audio"),
    );

    await expect(
      preloadSoundBackgrounds(readerFor("broken.wav") as any),
    ).rejects.toThrow("unsupported audio");
  });

  it("rejects ambiguous archive members instead of playing the first", async () => {
    const zip = new JSZip();
    zip.file("one/noise.wav", "first");
    zip.file("two/noise.wav", "second");
    const bytes = await zip.generateAsync({ type: "uint8array" });
    (fetchMedia as jest.Mock).mockResolvedValue(responseOf(bytes));

    await expect(
      preloadSoundBackgrounds(readerFor("cafe/noise.wav") as any),
    ).rejects.toThrow(/ambiguous/i);
    expect(audioCtx.decodeAudioData).not.toHaveBeenCalled();
  });
});
