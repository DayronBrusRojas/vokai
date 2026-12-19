"use client";

import type { useReaderAudiobook } from "./reader-audiobook";
import { ReaderAudioPlayer } from "./reader-audio-player";

type Audiobook = ReturnType<typeof useReaderAudiobook>;

/** Floating player bound to the chapter audiobook. */
export function AudiobookBar({
  audiobook,
  paragraphCount,
  onClose,
}: {
  audiobook: Audiobook;
  paragraphCount: number;
  onClose: () => void;
}) {
  return (
    <ReaderAudioPlayer
      settings={audiobook.settings}
      explicit={audiobook.explicit}
      global={audiobook.global}
      onSettingChange={audiobook.updateSetting}
      playing={audiobook.playing}
      loading={audiobook.loading}
      paragraph={audiobook.current}
      paragraphCount={paragraphCount}
      caption={audiobook.caption}
      error={audiobook.error}
      onToggle={audiobook.toggle}
      onPrevious={() => audiobook.step(-1)}
      onNext={() => audiobook.step(1)}
      onClose={() => {
        audiobook.stop();
        onClose();
      }}
    />
  );
}
