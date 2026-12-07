import { describe, expect, it } from 'vitest'
import { classifyFailure } from '../src/updates/desktop'
import { VerificationError } from '../src/updates/manager'

describe('classifyFailure (desktop update provider sketch)', () => {
  it('treats electron-updater checksum and signature codes as verification failures', () => {
    expect(classifyFailure({ code: 'ERR_CHECKSUM_MISMATCH', message: 'sha512 checksum mismatch' })).toBeInstanceOf(VerificationError)
    expect(classifyFailure({ code: 'ERR_UPDATER_INVALID_SIGNATURE', message: 'not signed by the application owner' })).toBeInstanceOf(VerificationError)
  })
  it('treats other codes and code-less network errors as download failures', () => {
    expect(classifyFailure({ code: 'ERR_UPDATER_ZIP_FILE_NOT_FOUND', message: 'x' })).not.toBeInstanceOf(VerificationError)
    expect(classifyFailure({ message: 'net::ERR_CONNECTION_REFUSED' })).not.toBeInstanceOf(VerificationError)
  })
  it('recognises Tauri updater signature messages', () => {
    for (const m of ['The signature verification failed', 'The signature was created with a different key than the one provided', 'The update was signed for version 1.0.0 but the update endpoint announced version 2.0.0.'])
      expect(classifyFailure({ message: m })).toBeInstanceOf(VerificationError)
    expect(classifyFailure({ message: 'error sending request for url (http://127.0.0.1:8766/x)' })).not.toBeInstanceOf(VerificationError)
  })
  it('keeps the original message', () => {
    expect(classifyFailure({ message: 'boom' }).message).toBe('boom')
  })
})
