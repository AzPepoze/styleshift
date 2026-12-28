import * as fs from "fs";
import * as path from "path";
import jsZip from "jszip";
import { log } from "./logger";

/** Zips every file under inputDir into outputFile, with "/" separators inside the zip. */
export async function zipFolder(inputDir: string, outputFile: string) {
	const zip = new jsZip();
	for (const relative of fs.readdirSync(inputDir, { recursive: true }) as string[]) {
		const filePath = path.join(inputDir, relative);
		if (fs.statSync(filePath).isFile()) zip.file(relative.split(path.sep).join("/"), fs.readFileSync(filePath));
	}
	const content = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
	fs.writeFileSync(outputFile, content);
	log.success(`Created ${path.basename(outputFile)} (${content.length} bytes)`);
}
