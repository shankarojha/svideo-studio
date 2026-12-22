import type {
    DerivedFramePromptPair,
    FramePromptContextInput,
} from "./image.types.js";

const DEFAULT_NEGATIVE_PROMPT =
    "illustration, cartoon, anime, comic, 2d, cel shaded, digital painting, drawing, sketch, " +
    "poster, border, black border, frame, blurry, low quality, worst quality, deformed, distorted, " +
    "disfigured, extra limbs, mutated hands, text, watermark, signature, inconsistent clothing, " +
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
        ctx.characterAppearance ?? null,
        ctx.clothing ? `wearing ${ctx.clothing}` : null,
    ]);

    const sharedWorld = compactClauses([
        ctx.environment ?? null,
        ctx.sceneObjects ?? null,
        ctx.weather ?? null,
        ctx.lighting ?? null,
        ctx.cameraPerspective ?? null,
        ctx.artDirection ?? null,
        ctx.colorGrading ?? null,
    ]);

    const baseScene = ctx.sceneDescription.trim();
    const openingAction =
        ctx.firstStateAction?.trim() ||
        "initial opening moment of the shot, subject positioned at starting mark before main movement";

    const closingState =
        ctx.lastStateOutcome?.trim() ||
        "later moment near the end of the same continuous shot, natural progression of pose, position, and subtle environmental motion while preserving identical framing and scene layout";

    const firstFramePrompt = compactClauses([
        sharedIdentity,
        openingAction,
        baseScene,
        sharedWorld,
        "cinematic opening frame",
    ]);

    const lastFramePrompt = compactClauses([
        sharedIdentity,
        closingState,
        baseScene,
        sharedWorld,
        "exact same scene, lighting, and character continuity",
    ]);

    return {
        firstFramePrompt,
        lastFramePrompt,
        negativePrompt: DEFAULT_NEGATIVE_PROMPT,
    };
}
