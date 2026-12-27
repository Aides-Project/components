// A reproducible ZIP subset. Files are never extracted and archive paths never reach the OS.
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { crc32 } from 'node:zlib'
import { createHash } from 'node:crypto'
export type Files = Map<string, Buffer>
export const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex')

export function fail(code: string, field: string, message: string): never {
  throw Object.assign(new Error(message), {code, field})
}

export function checkPath(path: string, names: Set<string>, size: number) {
  const parts = path.split('/')
  if (parts.length > 7 || path.length > 240 || parts.some(p => !/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(p) || p.endsWith('.')))
    fail('path', path, 'Use a relative ASCII path with at most seven normal segments.')
  if (names.has(path.toLowerCase())) fail('duplicate', path, 'Rename this colliding path.')
  names.add(path.toLowerCase())
  if (size > 524288) fail('size', path, 'Reduce the file below 512 KiB.')
}

export function folder(root: string): Files {
  const files: Files = new Map(), names = new Set<string>()
  let total = 0
  if (!lstatSync(root).isDirectory()) fail('path', root, 'Choose a real component directory.')
  function visit(prefix: string) {
    for (const entry of readdirSync(join(root, prefix), {withFileTypes:true})) {
      const path = prefix + entry.name
      const f = join(root, path), stat = lstatSync(f)
      checkPath(path, names, stat.size)
      // Empty directories disappear from a ZIP. Reject the second root before
      // either packing this tree or adding files to an otherwise empty root.
      if (!prefix && names.has('connector') && names.has('connectors'))
        fail('path', root, 'Remove the extra connector/ or connectors/ directory.')
      if (names.size > 896) fail('size', path, 'Reduce the directory count.')
      if (stat.isDirectory()) { visit(path + '/'); continue }
      if (!stat.isFile() || stat.nlink !== 1) fail('path', path, 'Remove links and special files.')
      if (files.size >= 128 || (total += stat.size) > 4194304)
        fail('size', path, 'Use at most 128 files and 4 MiB.')
      files.set(path, readFileSync(f))
    }
  }
  visit('')
  return files
}

export function pack(files: Files): Buffer {
  const local: Buffer[] = [], central: Buffer[] = []
  let offset = 0
  for (const path of [...files.keys()].sort()) {
    const name = Buffer.from(path), data = files.get(path)!
    const h = Buffer.alloc(30)
    h.writeUInt32LE(0x04034b50)
    h.writeUInt16LE(20,4)
    h.writeUInt16LE(0x800,6)
    h.writeUInt16LE(33,12) // January 1, 1980
    h.writeUInt32LE(crc32(data),14)
    h.writeUInt32LE(data.length,18)
    h.writeUInt32LE(data.length,22)
    h.writeUInt16LE(name.length,26)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50)
    c.writeUInt16LE(0x0314,4)
    h.copy(c,6,4,30)
    c.writeUInt32LE(0o100644 * 65536,38)
    c.writeUInt32LE(offset,42)
    central.push(c,name)
    local.push(h,name,data)
    offset += h.length + name.length + data.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(files.size,8)
  end.writeUInt16LE(files.size,10)
  end.writeUInt32LE(central.reduce((n,b)=>n+b.length,0),12)
  end.writeUInt32LE(offset,16)
  return Buffer.concat([...local,...central,end])
}

export function unzip(zip: Buffer): Files {
  const bad = () => fail('zip','archive','Use the canonical stored ZIP produced by aides-component package.')
  if (zip.length > 5242880 || zip.length < 22) bad()
  const files: Files = new Map(), names = new Set<string>()
  let p = 0, total = 0
  while (p+30 <= zip.length && zip.readUInt32LE(p) === 0x04034b50) {
    const size = zip.readUInt32LE(p+18), start = p+30, end = start+zip.readUInt16LE(p+26)
    if (zip.readUInt16LE(p+8) || end+size > zip.length) bad()
    const name = zip.subarray(start,end).toString('utf8')
    checkPath(name,names,size)
    if (files.size >= 128 || (total += size) > 4194304) bad()
    files.set(name,zip.subarray(end,end+size))
    p = end+size
  }
  // Enforce directory consistency, CRC, offsets, permissions and absence of hidden records.
  if (!files.size || !pack(files).equals(zip)) bad()
  return files
}

export function archive(path: string) {
  const stat = lstatSync(path)
  if (!stat.isFile() || stat.size > 5242880) fail('zip', path, 'Select a ZIP of at most 5 MiB.')
  return readFileSync(path)
}
