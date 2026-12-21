import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import type { ComfyUIClient } from "../comfyui/comfyui.client.js";
import type { ComfyUIImage } from "../comfyui/comfyui.types.js";
import { AppError } from "../../utils/app-error.js";
import type { FrameType } from "./image.types.js";

function detectImageExtension(buffer: Buffer): "png" | "jpg" | "webp" {
    if (buffer.length < 16) {
        throw new AppError("Generated image file is empty or too small.", 500);
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
    ) {
        return "png";
    }

    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return "jpg";
    }

    // WebP: RIFF....WEBP
    if (
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
    ) {
        return "webp";
    }

    throw new AppError(
        "Image validation failed: file is not a valid PNG, JPEG, or WebP image.",
        400,
    );
}

export class ImageStorageService {
    constructor(
        private readonly client: ComfyUIClient,
        private readonly storageRoot: string,
    ) {}

    async saveFromComfyUI(input: {
        projectId: string;
        shotNumber: number;
        generationId: string;
        frameType: FrameType;
        output: ComfyUIImage;
    }): Promise<{ relativePath: string; absolutePath: string }> {
        const buffer = await this.client.getView({
            filename: input.output.filename,
            subfolder: input.output.subfolder,
            type: input.output.type,
        });

        return this.saveValidatedBuffer({
            projectId: input.projectId,
            shotNumber: input.shotNumber,
            generationId: input.generationId,
            frameType: input.frameType,
            buffer,
        });
    }

    async saveFromBase64(input: {
        projectId: string;
        shotNumber: number;
        generationId: string;
        frameType: FrameType;
        dataUrlOrBase64: string;
    }): Promise<{ relativePath: string; absolutePath: string }> {
        const stripped = input.dataUrlOrBase64.replace(
            /^data:image\/[a-zA-Z0-9.+-]+;base64,/,
            "",
        );
        const buffer = Buffer.from(stripped, "base64");
        return this.saveValidatedBuffer({
            projectId: input.projectId,
            shotNumber: input.shotNumber,
            generationId: input.generationId,
            frameType: input.frameType,
            buffer,
        });
    }

    async saveValidatedBuffer(input: {
        projectId: string;
        shotNumber: number;
        generationId: string;
        frameType: FrameType;
        buffer: Buffer;
    }): Promise<{ relativePath: string; absolutePath: string }> {
        const ext = detectImageExtension(input.buffer);

        const relativePath = path.join(
            "projects",
            input.projectId,
            "shots",
            String(input.shotNumber),
            "frames",
            `${input.frameType}-${input.generationId}.${ext}`,
        );

        const absolutePath = path.resolve(this.storageRoot, relativePath);
        await mkdir(path.dirname(absolutePath), { recursive: true });
        await writeFile(absolutePath, input.buffer);

        const info = await stat(absolutePath);
        if (!info.isFile() || info.size < 16) {
            throw new AppError("Saved image file failed post-write validation.", 500);
        }

        return { relativePath, absolutePath };
    }
}
