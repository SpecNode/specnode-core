import { Command } from 'commander';
import { readdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export async function dynamicCommandLoader(program: Command, extraDirs: string[] = []) {
  const commandsPath = join(__dirname, 'commands');

  if (!existsSync(commandsPath)) {
    return;
  }

  const files = readdirSync(commandsPath)
    .filter(file =>
      file.endsWith('.js') &&
      !file.endsWith('.d.ts') &&
      !file.endsWith('.test.js') &&
      !file.endsWith('.spec.js')
    );

  for (const file of files) {
    const filePath = join(commandsPath, file);
    try {
      const module = await import(pathToFileURL(filePath).href);
      if (module.default && typeof module.default === 'function') {
        module.default(program);
      }
    } catch (error) {
      console.error(`Failed to load command from ${file}:`, error);
    }
  }

  // Scan module-registered command directories
  for (const extraDir of extraDirs) {
    if (!existsSync(extraDir)) {
      continue;
    }
    const extraFiles = readdirSync(extraDir)
      .filter(file =>
        file.endsWith('.js') &&
        !file.endsWith('.d.ts') &&
        !file.endsWith('.test.js') &&
        !file.endsWith('.spec.js')
      );
    for (const file of extraFiles) {
      const filePath = join(extraDir, file);
      try {
        const module = await import(pathToFileURL(filePath).href);
        if (module.default && typeof module.default === 'function') {
          module.default(program);
        }
      } catch (error) {
        console.error(`Failed to load command from ${extraDir}/${file}:`, error);
      }
    }
  }
}
