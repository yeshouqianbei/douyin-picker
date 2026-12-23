import fs from 'node:fs'
import {createHash,verify,X509Certificate} from 'node:crypto'
import assert from 'node:assert/strict'
const apk=fs.readFileSync('./build/Shiying-Android-v1.0.1.apk')
const end=Buffer.from(apk.subarray(-22))
const cd=end.readUInt32LE(16)
const block=cd-Number(apk.readBigUInt64LE(cd-24))-8
assert.equal(apk.subarray(cd-16,cd).toString(),'APK Sig Block 42')
assert.equal(apk.readBigUInt64LE(block),apk.readBigUInt64LE(cd-24))
assert.equal(apk.readUInt32LE(block+16),0x7109871a)
assert.equal(Number(apk.readBigUInt64LE(block+8)),cd-24-block-16)
function stream(b){
  let off=0
  return {int(){const n=b.readUInt32LE(off);off+=4;return n},take(){const n=this.int();off+=n;assert.ok(off<=b.length);return b.subarray(off-n,off)},done(){assert.equal(off,b.length)}}
}
const v=stream(apk.subarray(block+20,cd-24)),all=stream(v.take()),s=stream(all.take())
v.done();all.done()
const data=s.take(),sig=stream(stream(s.take()).take()),pub=s.take()
s.done()
const payload=stream(data),dig=stream(stream(payload.take()).take())
const cert=new X509Certificate(stream(payload.take()).take())
assert.equal(payload.take().length,0)
payload.done()
assert.ok(cert.publicKey.export({type:'spki',format:'der'}).equals(pub))
assert.equal(sig.int(),259);assert.equal(dig.int(),259)
assert.ok(verify('sha256',data,cert.publicKey,sig.take()))
end.writeUInt32LE(block,16)
const sha=()=>createHash('sha256')
const sum=sha().update(Buffer.from([0x5a,3,0,0,0]))
for(const content of [apk.subarray(0,block),apk.subarray(cd,-22),end]){
  assert.ok(content.length<1048576)
  const head=Buffer.alloc(5)
  head[0]=0xa5
  head.writeUInt32LE(content.length,1)
  sum.update(sha().update(head).update(content).digest())
}
assert.ok(sum.digest().equals(dig.take()))
console.log('APK v2 signature and content digest OK',apk.length,'bytes')
