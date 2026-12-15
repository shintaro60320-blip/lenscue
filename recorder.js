// The preview is mirrored in CSS only. Only the original audio/video tracks are recorded.
window.Capture = class Capture {
  constructor(liveVideo, onInterrupt) {
    this.live = liveVideo;
    this.onInterrupt = onInterrupt;
    this.stream = this.pending = this.take = null;
  }

  async open() {
    if (this.take && !this.take.done) throw new Error('先に録画を停止してください。');
    this.close();
    if (!window.isSecureContext) throw new Error('HTTPSの撮影ページを開いてください。');
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      throw new Error('このブラウザでは録画できません。SafariまたはChromeで開いてください。');
    }
    const request = {};
    this.pending = request;
    const cancel = new Promise((_, reject) => {
      request.abort = () => reject(new DOMException('カメラの準備を中止しました。', 'AbortError'));
    });
    try {
      // A permission prompt cannot be revoked. Release a late grant even after a new open().
      const grant = navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'user' }, width: { ideal: 1920 }, height: { ideal: 1080 },
                 frameRate: { ideal: 30 } },
        audio: { sampleRate: { ideal: 48000 } }
      }).then(stream => {
        if (this.pending !== request) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        this.stream = stream;
        this.live.playsInline = this.live.muted = true;
        this.live.style.objectFit = 'contain';
        this.live.style.transform = 'scaleX(-1)';
        this.live.srcObject = stream;
        return this.live.play();
      });
      await Promise.race([grant, cancel]);
      if (this.pending !== request) throw new Error();
      this.pending = null;
    } catch (error) {
      if (this.pending !== request) throw new DOMException('カメラの準備を中止しました。', 'AbortError');
      this.pending = null;
      this.close();
      const messages = {
        NotAllowedError: 'ブラウザでカメラとマイクの使用を許可してから、もう一度お試しください。',
        NotFoundError: 'カメラまたはマイクが見つかりません。端末の接続を確認してください。',
        NotReadableError: 'カメラやマイクを使用中のほかのアプリを閉じて、もう一度お試しください。'
      };
      throw new Error(messages[error.name] || 'カメラとマイクを準備できませんでした。ブラウザの設定を確認してください。');
    }
  }

  release() {
    if (!this.stream) return;
    if (this.live.srcObject === this.stream) this.live.srcObject = null;
    this.stream.getTracks().forEach(track => track.stop());
    this.stream = null;
  }

  close() {
    this.pending?.abort();
    this.pending = this.take = null;
    this.release();
  }

  start() {
    if (this.take) throw new Error('すでに録画を開始しています。');
    const stream = this.stream;
    const ready = track => track.readyState === 'live' && track.enabled && !track.muted;
    if (!stream?.getVideoTracks().some(ready) || !stream.getAudioTracks().some(ready)) {
      throw new Error('カメラまたはマイクが停止しています。撮影画面を開き直してください。');
    }
    for (const mimeType of ['video/mp4;codecs=avc1.42E028,mp4a.40.2', 'video/mp4',
                            'video/webm;codecs=vp8,opus', 'video/webm', '']) {
      try {
        if (mimeType && !MediaRecorder.isTypeSupported(mimeType)) continue;
        const rec = new MediaRecorder(stream, mimeType ? { mimeType } : {});
        rec.start(1000);
        this.watch(rec, stream);
        return;
      } catch (error) {
        if (error.name === 'SecurityError') break;
      }
    }
    throw new Error('録画を開始できませんでした。SafariまたはChromeで開き直してください。');
  }

  watch(rec, stream) {
    const take = this.take = { rec, chunks: [], done: false, stopping: false, notified: false };
    // onstop may arrive before the caller requests stop(). Keep the result available.
    take.finished = new Promise(resolve => { take.finish = resolve; });
    const interrupt = reason => {
      if (this.take !== take || take.notified || take.stopping) return;
      take.notified = true;
      this.onInterrupt(reason);
    };
    const lost = () => interrupt('カメラまたはマイクが中断されました。');
    for (const track of stream.getTracks()) {
      track.addEventListener('ended', lost);
      track.addEventListener('mute', lost);
    }
    rec.onerror = () => interrupt('録画中にエラーが発生しました。');
    rec.ondataavailable = event => {
      if (event.data?.size) take.chunks.push(event.data);
    };
    rec.onstop = () => {
      for (const track of stream.getTracks()) {
        track.removeEventListener('ended', lost);
        track.removeEventListener('mute', lost);
      }
      if (this.take === take) this.release();
      take.done = true;
      take.finish();
      interrupt('録画が途中で停止しました。');
    };
  }

  async stop() {
    const take = this.take;
    if (!take) throw new Error('録画が始まっていません。');
    if (!take.stopping && !take.done) {
      take.stopping = true;
      if (take.rec.state !== 'inactive') take.rec.stop();
    }
    // The final dataavailable is dispatched before stop, even after an encoder error.
    await take.finished;
    if (take.file) return take.file;
    if (!take.chunks.length) throw new Error('録画データがありません。短い動画で再度お試しください。');
    const type = (take.chunks[0].type || take.rec.mimeType).split(';')[0].trim().toLowerCase();
    const ext = { 'video/webm': 'webm', 'video/mp4': 'mp4', 'video/quicktime': 'mov',
                  'video/x-matroska': 'mkv' }[type] || 'video';
    const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
    take.file = new File(take.chunks, 'LensCue-' + stamp + '.' + ext, { type });
    take.chunks.length = 0;
    return take.file;
  }
};
