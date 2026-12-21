import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import type { ComfyUIClient } from "./comfyui/comfyui.client.js";
import type { ResolvedComfyUIVideo } from "./comfyui/comfyui.output.js";

export interface SaveVideoAssetInput {
    projectId: string;
    shotNumber: number;
    generationId: string;
    output: ResolvedComfyUIVideo;
}

export interface SavedVideoAsset {
    relativePath: string;
    absolutePath: string;
}

export class VideoAssetService {
    constructor(
        private readonly client: ComfyUIClient,
        private readonly storageRoot: string,
    ) { }

    async saveComfyUIVideo(
        input: SaveVideoAssetInput,
    ): Promise<SavedVideoAsset> {
        const filename = this.sanitizeFilename(
            input.output.filename,
        );

        const relativePath = path.join(
            "projects",
            input.projectId,
            "shots",
            String(input.shotNumber),
            "video",
            `generation-${input.generationId}-${filename}`,
        );

        const absolutePath = path.resolve(
            this.storageRoot,
            relativePath,
        );

        const outputDirectory = path.dirname(
            absolutePath,
        );

        await mkdir(outputDirectory, {
            recursive: true,
        });

        const videoBuffer =
            await this.client.getView({
                filename: input.output.filename,
                subfolder: input.output.subfolder,
                type: input.output.type,
            });

        await writeFile(
            absolutePath,
            videoBuffer,
        );

        return {
            relativePath,
            absolutePath,
        };
    }

    private sanitizeFilename(
        filename: string,
    ): string {
        const basename = path.basename(filename);

        const sanitized = basename.replace(
            /[^a-zA-Z0-9._-]/g,
            "_",
        );

        if (!sanitized) {
            throw new Error(
                "ComfyUI returned an invalid video filename.",
            );
        }

        return sanitized;
    }
}