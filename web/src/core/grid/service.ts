import { siteManifest } from '../data/manifest.ts'
import { EngineClient } from '../engine/client.ts'
import { createAssistant } from './assistant.ts'
import { createEditor } from './editor.ts'
import { type KeyValues, Library, memoryStorage } from './library.ts'

function browserStorage(): KeyValues | null {
  try {
    return window.localStorage
  } catch {
    return null // Blocked by the browser's privacy settings.
  }
}

const storage = browserStorage()

/** False if this browser will not keep anything after the tab closes. */
export const canSave = storage !== null

export const editor = createEditor(new Library(storage ?? memoryStorage()))

if (storage) window.addEventListener('storage', (event) => editor.changedElsewhere(event.key))

export const assistant = createAssistant(editor, { spawn: () => new EngineClient(), manifest: siteManifest })
