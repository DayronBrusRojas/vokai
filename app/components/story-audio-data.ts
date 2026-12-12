const sentence = "Mara lifted the lantern.";

export const storyAudio = {
  word: "lantern",
  sentence,
  passage: `${sentence} Its light reached the other side of the flooded passage.`,
  example: "The lantern swung from its hook.",
} as const;

export type StoryClip = keyof typeof storyAudio;
export const storyAudioVersion = "v1";
export const storyVoice = "am_michael";
export const storyIpa = "/ˈlæn.tɚn/";
