import type {
    ComfyUIHistory,
    ComfyUIVideo,
} from "./comfyui.types.js";

export interface ResolvedComfyUIVideo {
    filename: string;
    subfolder: string;
    type: string;
    format?: string;
    nodeId: string;
    outputVideoPath?: string;
}

/**
 * Validates and normalizes a video output returned by ComfyUI.
 *
 * ComfyUI may return optional metadata at the type level, but once we
 * resolve a video successfully, SVideo Studio requires filename,
 * subfolder, and type to be present.
 */
function assertVideoMetadata(
    video: ComfyUIVideo,
    nodeId: string,
): ResolvedComfyUIVideo {
    if (!video.filename) {
        throw new Error(
            `ComfyUI video output from node ${nodeId} is missing filename.`,
        );
    }

    /*
     * An empty subfolder is valid.
     *
     * Example:
     *   subfolder: ""
     *
     * We only reject an actually missing value.
     */
    if (video.subfolder === undefined) {
        throw new Error(
            `ComfyUI video output from node ${nodeId} is missing subfolder.`,
        );
    }

    if (!video.type) {
        throw new Error(
            `ComfyUI video output from node ${nodeId} is missing type.`,
        );
    }

    return {
        filename: video.filename,
        subfolder: video.subfolder,
        type: video.type,
        ...(video.format !== undefined
            ? {
                format: video.format,
            }
            : {}),
        nodeId,
    };
}

/**
 * Resolves the generated video from a completed ComfyUI execution.
 *
 * Resolution priority:
 *
 * 1. Pixaroma-specific `pixaroma_videos`
 * 2. Standard ComfyUI `videos`
 * 3. MP4 files exposed through `images`
 *
 * The resolver intentionally does not depend on a hard-coded node ID.
 */
export function resolveVideoOutput(
    history: ComfyUIHistory,
    promptId: string,
): ResolvedComfyUIVideo {
    const execution = history[promptId];

    if (!execution) {
        throw new Error(
            `ComfyUI history does not contain prompt ${promptId}.`,
        );
    }

    const outputs = execution.outputs;

    if (!outputs) {
        throw new Error(
            `ComfyUI execution ${promptId} completed without outputs.`,
        );
    }

    /*
     * ------------------------------------------------------------
     * 1. Prefer Pixaroma video outputs
     * ------------------------------------------------------------
     *
     * Your current MiniMax workflow produces:
     *
     * outputs
     *   └── 228
     *       └── pixaroma_videos
     *           └── Video_00021.mp4
     */
    for (const [nodeId, output] of Object.entries(outputs)) {
        const video = output.pixaroma_videos?.[0];

        if (!video) {
            continue;
        }

        return assertVideoMetadata(
            video,
            nodeId,
        );
    }

    /*
     * ------------------------------------------------------------
     * 2. Standard ComfyUI video outputs
     * ------------------------------------------------------------
     */
    for (const [nodeId, output] of Object.entries(outputs)) {
        const video = output.videos?.[0];

        if (!video) {
            continue;
        }

        return assertVideoMetadata(
            video,
            nodeId,
        );
    }

    /*
     * ------------------------------------------------------------
     * 3. Some video nodes expose MP4 through `images`
     * ------------------------------------------------------------
     *
     * Your current workflow also returns:
     *
     * images:
     * [
     *   {
     *     filename: "Video_00021.mp4",
     *     subfolder: "",
     *     type: "output",
     *     format: "video/mp4"
     *   }
     * ]
     *
     * Therefore we support this as a fallback.
     */
    for (const [nodeId, output] of Object.entries(outputs)) {
        const images = output.images;

        if (!images || images.length === 0) {
            continue;
        }

        const video = images.find(
            (item) =>
                item.format === "video/mp4" ||
                item.filename
                    .toLowerCase()
                    .endsWith(".mp4"),
        );

        if (!video) {
            continue;
        }

        return assertVideoMetadata(
            video,
            nodeId,
        );
    }

    throw new Error(
        `No video output was found in completed ComfyUI execution ${promptId}.`,
    );
}