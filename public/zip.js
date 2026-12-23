// ZIP32, stored entries. Already compressed images do not benefit from deflation.
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1
  return n
})

export function makeZip(files) {
  const parts = [], directory = []
  let offset = 0, centralSize = 0
  const now = new Date()
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  for (const { name, bytes } of files) {
    const filename = new TextEncoder().encode(name)
    let crc = 0xffffffff
    for (const b of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255]
    const local = new Uint8Array(30)
    const header = new DataView(local.buffer)
    header.setUint32(0, 0x04034b50, true)
    header.setUint16(4, 20, true)
    header.setUint16(6, 0x800, true)
    header.setUint16(10, time, true)
    header.setUint16(12, date, true)
    header.setUint32(14, ~crc, true)
    header.setUint32(18, bytes.length, true)
    header.setUint32(22, bytes.length, true)
    header.setUint16(26, filename.length, true)
    parts.push(local, filename, bytes)
    const central = new Uint8Array(46)
    const entry = new DataView(central.buffer)
    entry.setUint32(0, 0x02014b50, true)
    entry.setUint16(4, 20, true)
    central.set(local.subarray(4), 6)
    entry.setUint32(42, offset, true)
    directory.push(central, filename)
    offset += local.length + filename.length + bytes.length
    centralSize += central.length + filename.length
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, centralSize, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...directory, end], { type: 'application/zip' })
}
