// Один видеотрек на всю запись, в том числе при смене камеры.
export async function prepareRound(s) {
  const camera = document.createElement('video'),
    canvas = document.createElement('canvas');
  canvas.width = canvas.height = 480;
  camera.muted = true;
  camera.playsInline = true;
  s.source = s.stream;
  camera.srcObject = s.source;
  await camera.play();
  if (s.ended) {
    return;
  }
  const ctx = canvas.getContext('2d'),
    soft = document.createElement('canvas'),
    sharp = document.createElement('canvas');
  soft.width = soft.height = 16;
  sharp.width = sharp.height = 480;
  const low = soft.getContext('2d'),
    high = sharp.getContext('2d');
  let detector = null,
    checking = false,
    last = 0;
  try {
    if (window.FaceDetector) detector = new window.FaceDetector({ maxDetectedFaces: 1, fastMode: true });
  } catch {}
  s.autoFocus = !!detector;
  s.center = [240, 230, 110, 158];
  const draw = () => {
    if (s.ended || s.pauseAt || camera.readyState < 2) return;
    const w = camera.videoWidth,
      h = camera.videoHeight,
      n = Math.min(w, h),
      ox = (w - n) / 2,
      oy = (h - n) / 2;
    const frame = (c, k) => c.drawImage(camera, ox, oy, n, n, 0, 0, k, k);
    if (!s.portrait) {
      frame(ctx, 480);
      return;
    }
    if (detector && !checking && performance.now() > last + 180 && !s.manual) {
      checking = true;
      last = performance.now();
      detector
        .detect(camera)
        .then((faces) => {
          if (!faces.length || s.manual || s.ended) return;
          const box = faces[0].boundingBox,
            scale = 480 / n;
          s.center = [
            (box.x + box.width / 2 - ox) * scale,
            (box.y + box.height / 2 - oy) * scale,
            Math.max(65, box.width * scale * 0.66),
            Math.max(89, box.height * scale * 0.8),
          ];
        })
        .catch(() => {
          detector = null;
          s.autoFocus = false;
        })
        .finally(() => (checking = false));
    }
    frame(low, 16);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(soft, 0, 0, 480, 480);
    high.globalCompositeOperation = 'source-over';
    frame(high, 480);
    high.save();
    high.globalCompositeOperation = 'destination-in';
    high.translate(s.center[0], s.center[1]);
    high.scale(s.center[2], s.center[3]);
    const g = high.createRadialGradient(0, 0, 0.78, 0, 0, 1.17);
    g.addColorStop(0, '#000');
    g.addColorStop(1, '#0000');
    high.fillStyle = g;
    high.fillRect(-10, -10, 20, 20);
    high.restore();
    ctx.drawImage(sharp, 0, 0);
  };
  draw();
  const [track] = canvas.captureStream(25).getVideoTracks();
  if (!track) throw new Error('Нет видеотрека для обработки');
  s.stream = new MediaStream([track, ...s.source.getAudioTracks()]);
  s.drawing = setInterval(draw, 40);
  s.switchCam = async (facing) => {
    let next;
    const old = s.source;
    try {
      next = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { exact: facing } },
        audio: false,
      });
      const id = next.getVideoTracks()[0].getSettings().deviceId;
      if (s.ended || (id && id === old.getVideoTracks()[0].getSettings().deviceId)) throw Error();
      camera.srcObject = next;
      await camera.play();
      if (s.ended) throw Error();
      s.source = next;
      old.getVideoTracks().forEach((t) => t.stop());
    } catch (err) {
      next?.getTracks().forEach((t) => t.stop());
      if (!s.ended) {
        camera.srcObject = old;
        camera.play().catch(() => {});
      }
      throw err;
    }
  };
}
