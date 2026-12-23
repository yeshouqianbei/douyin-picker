import fs from 'node:fs'
import {createHash,createPrivateKey,sign,verify,X509Certificate} from 'node:crypto'
import assert from 'node:assert/strict'
const B=Buffer
const u=n=>{const b=B.alloc(4);b.writeUInt32LE(n);return b}
const long=n=>B.concat([u(n),u(0)])
const seq=(...args)=>{const b=B.concat(args);return B.concat([u(b.length),b])}
const hash=b=>createHash('sha256').update(b).digest()
const magic=B.from('APK Sig Block 42')
const bytes=fs.readFileSync('build/aligned.apk')
const eocd=bytes.subarray(-22)
assert.equal(eocd.readUInt32LE(),0x06054b50)
const start=eocd.readUInt32LE(16)
const cd=bytes.subarray(start,-22)
const prefix=bytes.subarray(0,start)
const digests=[]
for(const section of [prefix,cd,eocd]){
  for(let i=0;i<section.length;i+=1048576){
    const part=section.subarray(i,i+1048576)
    digests.push(hash(B.concat([B.from([0xa5]),u(part.length),part])))
  }
}
const digest=hash(B.concat([B.from([0x5a]),u(digests.length),...digests]))
const cert=fs.readFileSync('./build/shiying-cert.der')
const pub=new X509Certificate(cert).publicKey.export({type:'spki',format:'der'})
const key=createPrivateKey({key:fs.readFileSync('./build/shiying-key.pk8'),type:'pkcs8',format:'der'})
const alg=u(0x0103)
const signed=B.concat([seq(seq(alg,seq(digest))),seq(seq(cert)),seq()])
const signature=sign('sha256',signed,key)
assert.ok(verify('sha256',signed,new X509Certificate(cert).publicKey,signature))
const v2=seq(seq(seq(signed),seq(seq(alg,seq(signature))),seq(pub)))
const pair=B.concat([long(4+v2.length),u(0x7109871a),v2])
const len=long(pair.length+24)
const block=B.concat([len,pair,len,magic])
const end=B.from(eocd)
end.writeUInt32LE(start+block.length,16)
fs.writeFileSync('./build/Shiying-Android-v1.1.0.apk',B.concat([prefix,block,cd,end]))
