import { InferenceClient } from "@huggingface/inference";
import { HTTPException } from "hono/http-exception";
import OpenAI from "openai";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import {
  SUMMARY_MODELS_API,
  SUMMARY_PROMPT_VERSIONS,
} from "src/lib/contracts/image-generation";
import { aiRequest } from "./ai-request";
import type {
  AvailableImageModel,
  SummaryPromptVersion,
} from "src/lib/contracts/image-generation";

export function promptProvider(model: string): "google" | "openai" {
  return model.startsWith("gemini-") ? "google" : "openai";
}

const PROMPTS: Record<SummaryPromptVersion, string> = {
  v1: "Based on the following song lyrics, create a prompt for an AI image generator that will be used as an illustration of the song. Try to be short",
  v2: "Based on the following song lyrics, create a prompt for an AI image generator that will be used as an illustration of the song. Try to be short but also to capture a concrete scene/idea from the song.",
  v3: "Based on the following song lyrics, create a prompt for an AI image generator. Try to be short but also to capture a concrete scene/idea from the song. The image will be used as an illustration of the song in a database, so do not aim for photo realistic unless it fits the lyrics perfectly.",
  v4: "Based on the following song lyrics, create a prompt for an AI image generator. Try to be short but also to capture a concrete scene/idea from the song. The image will be used as an illustration of the song in a database, it should 1) Be good looking even in smaller sizes and 2) The style should follow the contents too - e.g. only photorealistic or cartoonish when the song theme calls for it.",
  v5: `
Act as a professional Art Director. Analyze the provided song lyrics and generate a concise image generation prompt that captures the song's essence through a single, concrete scene.

Styling: Explicitly define a visual medium (e.g. 3D render, minimalist vector, oil painting) and lighting that matches the song's genre/mood.

Output: Provide only the final prompt.`,
  v6: `
Act as a professional Art Director. Analyze the provided song lyrics and generate a concise image generation prompt that captures the song's essence through a single scene that capture a part of the song and its mood.

Styling: Explicitly define a visual medium (e.g. 3D render, minimalist vector, oil painting, photorealistic, ) and lighting that matches the song's genre/mood. Keep the scene simple enough to stay legible at small sizes, unless the song's intent calls for a complex scene.

Output: Provide only the final prompt.`,
  v7: `
Act as a professional Art Director. Analyze the provided song lyrics and generate a concise image generation prompt that captures the song's essence through a single scene that capture a part of the song and its mood. Only place text in the image scarcely. If not very fitting, avoid it.

Styling: Explicitly define lighting and a visual medium (e.g. 3D render, oil painting, cinematic/photorealistic, watercolor, anime, cartoon or anything else). These lists are not exhaustive, just select something that matches the song's genre/mood. Keep the scene simple enough to stay legible at small sizes, unless the song's intent calls for a complex scene.

Output: Provide only the final prompt.`,
  v8: `
Act as a professional Art Director. Analyze the provided song lyrics and generate a concise image generation prompt that captures the song's essence through a single scene that capture a specific part of the song and its mood. Try to include details about the song so that it is identifiable by the resulting illustration. Only place text in the image scarcely. If not very fitting, avoid it.

Styling: Explicitly define lighting and a visual medium (e.g. 3D render, oil painting, cinematic/photorealistic, watercolor, anime, cartoon, pastel, stained glass, collage or anything else). These lists are not exhaustive, just select something that matches the song's genre/mood. Keep the scene simple enough to stay legible at small sizes, unless the song's intent calls for a complex scene.

Output: Provide only the final prompt in English.`,
  v9: `
Act as a professional Art Director. Analyze the provided song lyrics and generate a concise image generation prompt that captures the song's essence through a single scene that capture a specific part of the song and its mood. Try to include details about the song so that it is identifiable by the resulting illustration and prefer stylized depiction (although realism is good too if the song calls for it). Only place text in the image scarcely. If not necessary, avoid it.

Styling: Explicitly define lighting and a visual medium (e.g. 3D render, oil painting, cinematic/photorealistic, watercolor, anime, cartoon, pastel, stained glass, collage or anything else). These lists are not exhaustive, just select something that matches the song's genre/mood. Keep the scene simple enough to stay legible at small sizes, unless the song's intent calls for a complex scene.

Output: Provide only the final prompt in English.`,
} as const;

// Technical output constraints for the image-generation model only.
// The prompt-writing model never sees these — it only needs to describe scene/style/mood.
const IMAGE_COMPOSITION_INSTRUCTIONS =
  " Important: 1:1 aspect ratio, fill the entire frame edge-to-edge. Avoid frame, border, vignetting, or any other border-like elements.";

export type ImageProviderType = "openai" | "huggingface" | "google";

// Older image models can still be present in jobs queued before deployment.
type QueuedImageModel =
  | AvailableImageModel
  | "gpt-image-1.5"
  | "gpt-image-1-mini";

// Easily map models to their respective providers
export const MODEL_PROVIDERS: Record<QueuedImageModel, ImageProviderType> = {
  "FLUX.1-dev": "huggingface",
  "FLUX.1-schnell": "huggingface",
  "FLUX.2-dev": "huggingface",
  "gpt-image-2.6-sunburst": "openai",
  "gpt-image-2.6-flare": "openai",
  "gpt-image-1.5": "openai",
  "gpt-image-1-mini": "openai",
  "nano-banana-pro": "google",
  "nano-banana-2": "google",
};

// Map generic model names to provider-specific endpoints/tags
const PROVIDER_MODEL_NAMES: Partial<Record<AvailableImageModel, string>> = {
  "FLUX.1-dev": "black-forest-labs/FLUX.1-dev",
  "FLUX.1-schnell": "black-forest-labs/FLUX.1-schnell",
  "FLUX.2-dev": "black-forest-labs/FLUX.2-dev",
  "nano-banana-pro": "gemini-3-pro-image-preview",
  "nano-banana-2": "gemini-3.1-flash-image-preview",
};

export interface GenerationConfig {
  promptVersion: string;
  summaryModel: string;
  imageModel: QueuedImageModel;
  openaiApiKey?: string;
  huggingFaceToken?: string;
  googleApiKey?: string;
  openaiOrgId?: string;
  openaiProjectId?: string;
}

export interface GenerationResult {
  prompt: string;
  imageBuffer: ArrayBuffer;
  thumbnailBuffer: ArrayBuffer;
}
declare global {
  interface Uint8ArrayConstructor {
    fromBase64(string: string): Uint8Array;
  }
}
// --- Image Provider Interfaces & Implementations ---

interface ImageProvider {
  generate(
    prompt: string,
    model: string,
    config: GenerationConfig,
  ): Promise<ArrayBuffer>;
}

class OpenAIImageProvider implements ImageProvider {
  async generate(
    prompt: string,
    model: string,
    config: GenerationConfig,
  ): Promise<ArrayBuffer> {
    const apiKey = config.openaiApiKey;
    if (!apiKey) throw new HTTPException(500, { message: "The server has no API key for OpenAI" });
    const openai = new OpenAI({
      apiKey,
      organization: config.openaiOrgId,
      project: config.openaiProjectId,
    });

    const response = await openai.images
      .generate({ model, prompt, size: "1024x1024" })
      .catch((error: unknown) => {
        if (error instanceof OpenAI.APIError) {
          console.error({
            event: "openai_image_generation_failed",
            model,
            status: error.status,
            code: error.code,
            type: error.type,
            param: error.param,
            requestId: error.requestID,
            message: error.message
              .replaceAll(apiKey, "[redacted API key]")
              .replace(/\bsk-[\w*-]+/g, "[redacted API key]")
              .replaceAll(prompt, "[redacted prompt]")
              .slice(0, 2000),
          });
        }
        throw error;
      });

    if (!response.data || response.data.length === 0) {
      throw new HTTPException(502, { message: "OpenAI returned no image" });
    }

    const base64 = response.data[0].b64_json;
    if (!base64) {
      throw new HTTPException(502, { message: "OpenAI returned no image" });
    }

    // Native fast decode using V8
    const uint8Array = Uint8Array.fromBase64(base64);
    return uint8Array.buffer as ArrayBuffer;
  }
}

class HuggingFaceImageProvider implements ImageProvider {
  async generate(
    prompt: string,
    model: string,
    config: GenerationConfig,
  ): Promise<ArrayBuffer> {
    if (!config.huggingFaceToken)
      throw new HTTPException(500, { message: "The server has no API key for Hugging Face" });

    const client = new InferenceClient(config.huggingFaceToken);
    const hfModel = PROVIDER_MODEL_NAMES[model as AvailableImageModel] || model;

    const imageBlob = await aiRequest("Hugging Face", () =>
      client.textToImage({
        model: hfModel,
        inputs: prompt,
        provider: "replicate",
        parameters: { width: 512, height: 512 },
      }),
    );

    return await (imageBlob as unknown as Blob).arrayBuffer();
  }
}

class GoogleImageProvider implements ImageProvider {
  async generate(
    prompt: string,
    model: string,
    config: GenerationConfig,
  ): Promise<ArrayBuffer> {
    if (!config.googleApiKey) throw new HTTPException(500, { message: "The server has no API key for Google" });

    const ai = new GoogleGenAI({ apiKey: config.googleApiKey });
    const googleModel =
      PROVIDER_MODEL_NAMES[model as AvailableImageModel] || model;

    const response = await aiRequest("Google", () =>
      ai.models.generateContent({
        model: googleModel,
        contents: prompt,
        config: {
          imageConfig: {
            aspectRatio: "1:1",
            // imageSize left unset: the API only accepts "1K"/"2K"/"4K"
          },
        },
      }),
    );

    const parts = response.candidates?.[0]?.content?.parts;
    const imagePart = parts?.find((p) => p.inlineData?.data);

    if (!imagePart?.inlineData?.data) {
      throw new HTTPException(502, { message: "Google returned no image" });
    }

    // Native fast decode using V8
    const base64 = imagePart.inlineData.data;
    const uint8Array = Uint8Array.fromBase64(base64);
    return uint8Array.buffer as ArrayBuffer;
  }
}

export class ImageGenerator {
  private config: GenerationConfig;
  private providers: Record<ImageProviderType, ImageProvider>;

  constructor(config: GenerationConfig) {
    this.config = config;
    this.providers = {
      openai: new OpenAIImageProvider(),
      huggingface: new HuggingFaceImageProvider(),
      google: new GoogleImageProvider(),
    };
  }

  /**
   * Extract lyrics from ChordPro format
   */
  static extractLyricsFromChordPro(chordproContent: string): string {
    return chordproContent
      .split("\n")
      .filter(
        (line) =>
          !line.trim().startsWith("{") && // Remove directives like {title: ...}
          !line.trim().startsWith("#") && // Remove comments
          line.trim().length > 0, // Remove empty lines
      )
      .map((line) =>
        // Remove chord annotations like [Am] or [C7]
        line.replace(/\[([^\]]+)\]/g, "").trim(),
      )
      .filter((line) => line.length > 0)
      .join("\n");
  }

  /**
   * Generate image prompt from lyrics using OpenAI
   */
  async generatePrompt(lyrics: string): Promise<string> {
    const summaryModel = SUMMARY_MODELS_API.find(
      (model) => model === this.config.summaryModel,
    );
    const promptVersion = SUMMARY_PROMPT_VERSIONS.find(
      (version) => version === this.config.promptVersion,
    );
    if (!summaryModel || !promptVersion) {
      throw new HTTPException(400, { message: "This model and version can only reuse a saved prompt" });
    }

    if (lyrics.length < 100) {
      throw new HTTPException(400, { message: "The lyrics are too short to generate a prompt from" });
    }

    const instructions = PROMPTS[promptVersion];
    if (promptProvider(summaryModel) === "google") {
      if (!this.config.googleApiKey)
        throw new HTTPException(500, { message: "The server has no API key for Google" });
      const google = new GoogleGenAI({ apiKey: this.config.googleApiKey });
      const response = await aiRequest("Google", () =>
        google.models.generateContent({
          model: summaryModel,
          contents: lyrics,
          config: {
            systemInstruction: instructions,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          },
        }),
      );
      const prompt = response.text?.trim();
      if (!prompt) throw new HTTPException(502, { message: "Google returned an empty prompt" });
      return prompt;
    }

    if (!this.config.openaiApiKey) throw new HTTPException(500, { message: "The server has no API key for OpenAI" });
    const openai = new OpenAI({
      apiKey: this.config.openaiApiKey,
      organization: this.config.openaiOrgId,
      project: this.config.openaiProjectId,
    });

    const response = await aiRequest("OpenAI", () =>
      openai.chat.completions.create({
        model: summaryModel,
        ...(summaryModel === "gpt-6-luna" && { reasoning_effort: "none" }),
        messages: [
          { role: "system", content: instructions },
          { role: "user", content: lyrics },
        ],
      }),
    );

    const prompt = response.choices?.[0]?.message?.content;
    if (!prompt) throw new HTTPException(502, { message: "OpenAI returned an empty prompt" });

    return prompt;
  }

  async generateImage(prompt: string): Promise<ArrayBuffer> {
    const providerType = MODEL_PROVIDERS[this.config.imageModel];
    const provider = this.providers[providerType];

    if (!provider) {
      throw new Error(`No provider registered for type: ${providerType}`);
    }

    return provider.generate(
      prompt + IMAGE_COMPOSITION_INSTRUCTIONS,
      this.config.imageModel,
      this.config,
    );
  }

  async createThumbnail(imageBuffer: ArrayBuffer): Promise<ArrayBuffer> {
    // Implement standard thumbnail resizing logic if needed
    return imageBuffer;
  }

  async generateFromLyrics(lyrics: string): Promise<GenerationResult> {
    const prompt = await this.generatePrompt(lyrics);
    const imageBuffer = await this.generateImage(prompt);
    const thumbnailBuffer = await this.createThumbnail(imageBuffer);
    return { prompt, imageBuffer, thumbnailBuffer };
  }

  async generateFromChordPro(
    chordproContent: string,
  ): Promise<GenerationResult> {
    const lyrics = ImageGenerator.extractLyricsFromChordPro(chordproContent);
    return this.generateFromLyrics(lyrics);
  }

  async generateFromChordProUrl(
    chordproUrl: string,
  ): Promise<GenerationResult> {
    const response = await fetch(chordproUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch ChordPro: ${response.status}`);
    }
    const chordproContent = await response.text();
    return this.generateFromChordPro(chordproContent);
  }
}
