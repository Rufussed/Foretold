import { MUSIC } from "./config";

export interface BackgroundMusic {
  readonly muted: boolean;
  readonly source: MusicSource;
  /** False when only the stored tracks may play, so there is no source to choose. */
  readonly canStream: boolean;
  setMuted(muted: boolean): void;
  setSource(source: MusicSource): void;
  dispose(): void;
}

const MUTED_KEY = "wizard-music-muted";
const SOURCE_KEY = "wizard-music-source";
const TRACK_INDEX_KEY = "wizard-music-track-index";

export type MusicSource = "stream" | "tracks";

const readMuted = (): boolean => {
  try {
    return localStorage.getItem(MUTED_KEY) === "true";
  } catch {
    return false;
  }
};

const saveMuted = (muted: boolean): void => {
  try {
    localStorage.setItem(MUTED_KEY, String(muted));
  } catch {
    // Storage unavailable: the choice lasts for this visit only.
  }
};

const readSource = (fallback: MusicSource): MusicSource => {
  try {
    const saved = localStorage.getItem(SOURCE_KEY);
    return saved === "tracks" || saved === "stream" ? saved : fallback;
  } catch {
    return fallback;
  }
};

const saveSource = (source: MusicSource): void => {
  try {
    localStorage.setItem(SOURCE_KEY, source);
  } catch {
    // Storage unavailable: the choice lasts for this visit only.
  }
};

const readTrackIndex = (): number => {
  try {
    const value = Number.parseInt(localStorage.getItem(TRACK_INDEX_KEY) ?? "", 10);
    return Number.isInteger(value) && value >= 0 && value < MUSIC.urls.length ? value : 0;
  } catch {
    return 0;
  }
};

const saveTrackIndex = (index: number): void => {
  try {
    localStorage.setItem(TRACK_INDEX_KEY, String(index));
  } catch {
    // Storage unavailable: the playlist position lasts for this visit only.
  }
};

// With `tracksOnly` the live stream never plays; the source the player chose
// for the other modes stays saved as it was. `defaultSource` is what plays until
// the player has chosen one.
export function createBackgroundMusic({
  tracksOnly = false,
  defaultSource = "tracks",
}: { tracksOnly?: boolean; defaultSource?: MusicSource } = {}): BackgroundMusic {
  const canStream = !tracksOnly && MUSIC.streams.length > 0;
  let currentIndex = readTrackIndex();
  let disposed = false;
  let muted = readMuted();
  let source = readSource(defaultSource);
  if (!canStream) {
    source = "tracks";
  }
  const silenced = (): boolean => muted;

  let streamIndex = 0;
  let streaming = source === "stream";

  // No source yet: a muted visit never connects to the stream, whose
  // connection would otherwise open with the page. start() gives it one.
  const audio = new Audio();
  audio.loop = false;
  audio.volume = 0;
  audio.preload = "auto";

  // Rises from silence to full volume once the music actually starts playing: the
  // first time, when the stream connects or the tracks begin, and again after
  // being unmuted. The next track in a playlist carries on at full volume.
  let needsFade = true;
  let fadeFrame = 0;
  const stopFade = (): void => {
    cancelAnimationFrame(fadeFrame);
    fadeFrame = 0;
  };
  const fadeIn = (): void => {
    stopFade();
    const seconds = MUSIC.fadeInSeconds;
    if (seconds <= 0) {
      audio.volume = MUSIC.volume;
      return;
    }
    audio.volume = 0;
    const startedAt = performance.now();
    const step = (now: number): void => {
      // The frame's timestamp can come just before the moment the fade started.
      const progress = Math.min(Math.max((now - startedAt) / (seconds * 1000), 0), 1);
      audio.volume = MUSIC.volume * progress;
      fadeFrame = progress < 1 ? requestAnimationFrame(step) : 0;
    };
    fadeFrame = requestAnimationFrame(step);
  };

  const unlockEvents = ["pointerdown", "keydown"] as const;

  const start = (): void => {
    if (disposed || silenced()) {
      return;
    }

    if (!audio.getAttribute("src")) {
      audio.src = streaming ? MUSIC.streams[streamIndex] : MUSIC.urls[currentIndex];
    }
    audio.play().catch(() => {
      for (const type of unlockEvents) {
        window.addEventListener(
          type,
          retryOnInteraction,
          true,
        );
      }
    });
  };

  const retryOnInteraction = (): void => {
    for (const type of unlockEvents) {
      window.removeEventListener(
        type,
        retryOnInteraction,
        true,
      );
    }

    start();
  };

  const playNext = (): void => {
    if (disposed || silenced()) {
      return;
    }

    currentIndex =
      (currentIndex + 1) % MUSIC.urls.length;
    saveTrackIndex(currentIndex);

    audio.src = MUSIC.urls[currentIndex];
    start();
  };

  const fallBackToTracks = (): void => {
    if (!streaming || disposed) {
      return;
    }

    needsFade = true;
    streamIndex += 1;
    if (streamIndex < MUSIC.streams.length) {
      console.warn(`[music] a stream failed; trying ${MUSIC.streams[streamIndex]}`);
      audio.src = MUSIC.streams[streamIndex];
    } else {
      console.warn("[music] the streams failed; playing the tracks");
      streaming = false;
      audio.src = MUSIC.urls[currentIndex];
    }
    start();
  };

  audio.addEventListener("playing", () => {
    console.info(`[music] playing ${audio.currentSrc}`);
    if (needsFade) {
      needsFade = false;
      fadeIn();
    }
  });
  audio.addEventListener("error", () =>
    console.warn(`[music] could not play ${audio.currentSrc} (media error ${audio.error?.code ?? "?"})`),
  );

  // A stream only "ends" if the connection drops.
  audio.addEventListener("ended", () => (streaming ? fallBackToTracks() : playNext()));
  audio.addEventListener("error", fallBackToTracks);
  // Stops or restarts the music to match whichever mute is now in force.
  const applyMute = (): void => {
    if (disposed) return;
    if (silenced()) {
      stopFade();
      audio.pause();
      if (streaming) {
        // Stop downloading the stream; it comes back live, not from where it paused.
        audio.removeAttribute("src");
        audio.load();
      }
    } else {
      needsFade = true;
      if (streaming) {
        audio.src = MUSIC.streams[streamIndex];
      }
      start();
    }
  };
  start();

  return {
    canStream,

    get muted() {
      return muted;
    },

    get source() {
      return source;
    },

    setMuted(next: boolean): void {
      muted = next;
      saveMuted(next);
      applyMute();
    },

    setSource(next: MusicSource): void {
      if (disposed || source === next || !canStream) return;
      source = next;
      saveSource(next);
      streamIndex = 0;
      streaming = source === "stream";
      needsFade = true;
      stopFade();
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      start();
    },

    dispose(): void {
      disposed = true;
      stopFade();
      audio.removeEventListener("ended", playNext);

      for (const type of unlockEvents) {
        window.removeEventListener(
          type,
          retryOnInteraction,
          true,
        );
      }

      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    },
  };
}

// import { MUSIC } from "./config";

// export interface BackgroundMusic {
//   readonly muted: boolean;
//   setMuted(muted: boolean): void;
//   dispose(): void;
// }

// const MUTED_KEY = "wizard-music-muted";

// const readMuted = (): boolean => {
//   try {
//     return localStorage.getItem(MUTED_KEY) === "true";
//   } catch {
//     return false;
//   }
// };

// const saveMuted = (muted: boolean) => {
//   try {
//     localStorage.setItem(MUTED_KEY, String(muted));
//   } catch {
//     // Storage unavailable: the choice lasts for this visit only.
//   }
// };

// // The ambient track, looping while the 3D view is open. Muting is remembered
// // in this browser. Browsers may refuse to start audio before the page has been
// // interacted with; then it starts on the first click, tap or key press.
// export function createBackgroundMusic(): BackgroundMusic {
//   const audio = new Audio(MUSIC.url);
//   audio.loop = true;
//   audio.volume = MUSIC.volume;
//   audio.preload = "auto";

//   let muted = readMuted();
//   let disposed = false;

//   const unlockEvents = ["pointerdown", "keydown"] as const;
//   const retryOnInteraction = () => {
//     for (const type of unlockEvents) window.removeEventListener(type, retryOnInteraction, true);
//     start();
//   };

//   const start = () => {
//     if (disposed || muted) return;
//     audio.play().catch(() => {
//       // Not allowed yet: wait for the player to interact with the page.
//       for (const type of unlockEvents) window.addEventListener(type, retryOnInteraction, true);
//     });
//   };

//   start();

//   return {
//     get muted() {
//       return muted;
//     },

//     setMuted(next) {
//       muted = next;
//       saveMuted(next);
//       if (next) audio.pause();
//       else start();
//     },

//     dispose() {
//       disposed = true;
//       for (const type of unlockEvents) window.removeEventListener(type, retryOnInteraction, true);
//       audio.pause();
//       audio.removeAttribute("src");
//       audio.load();
//     },
//   };
// }
