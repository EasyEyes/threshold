/**
 * faceTrackingHold — keep RemoteCalibrator's face model off the GPU while a
 * page needs every frame (the display-precision test's flicker).
 *
 * WHY. When the participant chooses a camera (rc.selectCamera, in the
 * compatibility flow), RemoteCalibrator starts a camera loop that never
 * stops. From the moment the face model is loaded (preloadStudyMedia loads
 * it on the "Download resources" page), every pass of that loop runs the
 * model on the current camera frame, up to about 30 times a second, whether
 * or not anything uses the result. Nothing does until calibration starts.
 * The model runs on the GPU, through the GPU process that also puts the
 * experiment's canvas on the screen, and takes frames from it. Measured in
 * Chrome with a face in view: on a 144 Hz laptop with a fast GPU the page
 * lost a tenth of its frames, and under software rendering it stalled for
 * up to 1.5 s at a time. With the camera on, screen recordings of two
 * MacBooks show the display-precision page's 8 Hz flicker as an irregular
 * 1 to 3 Hz.
 *
 * HOW. The loop skips the model while webgazer.params.paused is true, and
 * still copies camera frames, which costs little. The flag is written
 * directly in both directions: webgazer.resume() would start one more loop
 * beside the ones that are already running (RemoteCalibrator 0.9.173).
 *
 * Import-free on purpose: unit tests load this module without PsychoJS.
 */

/**
 * Stop RemoteCalibrator's camera loop from running the face model until
 * release() is called. Does nothing (held: false) when the camera is off,
 * when the loop is already paused, or when `rc` has no tracker.
 *
 * @param {any} rc - the RemoteCalibrator instance
 * @returns {{held: boolean, release: () => void}} release() undoes the hold,
 *   once; later calls do nothing.
 */
export const holdFaceTracking = (rc) => {
  const params = rc?.gazeTracker?.webgazer?.params;
  let held = !!params && params.videoIsOn === true && params.paused === false;
  if (held) params.paused = true;
  return {
    held,
    release: () => {
      if (!held) return;
      held = false;
      params.paused = false;
    },
  };
};
