import type {
    DerivedFramePromptPair,
    FramePromptContextInput,
} from "./image.types.js";

const DEFAULT_NEGATIVE_PROMPT =
    "blurry, low quality, worst quality, deformed, distorted, disfigured, " +
    "extra limbs, mutated hands, text, watermark, signature, inconsistent clothing, " +
    "different character, sudden scene change, oversaturated";

function compactClauses(parts: Array<string | null | undefined>): string {
    return parts
        .map((part) => (part ?? "").trim())
        .filter((part) => part.length > 0)
        .join(", ");
}

/**
 * Derives distinct, continuity-preserving First Frame and Last Frame prompts
 * from shared shot & project context.
 *
 * Both frames share identical character identity, clothing, environment,
 * lighting, weather, camera perspective, art direction, color grading, and
 * layout, while advancing the action/pose/state plausibly between start and end.
 */
export function buildContinuityFramePrompts(
    ctx: FramePromptContextInput,
): DerivedFramePromptPair {
    const sharedIdentity = compactClauses([
        ctx.characterAppearance
            ? `character: ${ctx.characterAppearance}`
            : null,
        ctx.clothing ? `wearing ${ctx.clothing}` : null,
    ]);

    const sharedWorld = compactClauses([
        ctx.environment ? `environment: ${ctx.environment}` : null,
        ctx.sceneObjects ? `scene elements: ${ctx.sceneObjects}` : null,
        ctx.weather ? `weather: ${ctx.weather}` : null,
        ctx.lighting ? `lighting: ${ctx.lighting}` : null,
        ctx.cameraPerspective ? `camera: ${ctx.cameraPerspective}` : null,
        ctx.artDirection ? `style: ${ctx.artDirection}` : null,
        ctx.colorGrading ? `color grading: ${ctx.colorGrading}` : null,
    ]);

    const baseScene = ctx.sceneDescription.trim();
    const openingAction =
        ctx.firstStateAction?.trim() ||
        "initial opening moment of the shot, subject positioned at starting mark before main movement";

    const closingState =
        ctx.lastStateOutcome?.trim() ||
        "later moment near the end of the same continuous shot, natural progression of pose, position, and subtle environmental motion while preserving identical framing and scene layout";

    const firstFramePrompt = compactClauses([
        `Opening frame of continuous cinematic shot: ${baseScene}`,
        openingAction,
        sharedIdentity,
        sharedWorld,
        "exact scene continuity baseline",
    ]);

    const lastFramePrompt = compactClauses([
        `Final frame of the exact same continuous cinematic shot: ${baseScene}`,
        closingState,
        sharedIdentity,
        sharedWorld,
        "strict visual continuity with opening frame, same location, same lighting, same character appearance and clothing",
    ]);

    return {
        firstFramePrompt,
        lastFramePrompt,
        negativePrompt: DEFAULT_NEGATIVE_PROMPT,
    };
}
