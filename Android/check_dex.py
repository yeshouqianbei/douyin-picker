import struct as st, hashlib,zlib,zipfile
with zipfile.ZipFile('./build/Shiying-Android-v1.1.0.apk') as file:
    assert not file.testzip()
    b=file.read('classes.dex')
def w(i):return st.unpack_from('<I',b,i)[0]
def h(i):return st.unpack_from('<H',b,i)[0]
def read(i):
    v=0;shift=0
    while True:
        a=b[i];i+=1;v|=(a&127)<<shift
        if a<128:return v,i
        shift+=7
def string(addr):
    size,start=read(addr)
    assert b[start+size]==0
    return b[start:start+size].decode()
assert b[:8]==b'dex\n035\0' and len(b)==w(32)
assert w(8)==zlib.adler32(b[12:]) and b[12:32]==hashlib.sha1(b[32:]).digest()
strings=[string(w(w(60)+4*i)) for i in range(w(56))]
types=[strings[w(w(68)+4*i)] for i in range(w(64))]
assert sorted(set(strings))==strings and sorted(set(types))==types
protos=[]
for i in range(w(72)):
    pos=w(76)+12*i;a=w(pos+8)
    parms=tuple(types[h(a+4+2*j)] for j in range(w(a) if a else 0))
    protos.append((types[w(pos+4)],parms))
assert protos==sorted(set(protos))
methods=[]
for i in range(w(88)):
    pos=w(92)+8*i;methods.append((types[h(pos)],strings[w(pos+4)],protos[h(pos+2)]))
assert methods==sorted(set(methods))
c=w(100);di=w(c+20)
assert types[w(c)]=='Lcn/shiying/picker/MainActivity;' and types[w(c+8)]=='Landroid/app/Activity;'
bridge=[]
for i in range(w(di+8)):
    k=di+16+i*8
    annotation=w(w(k+4)+4)
    assert b[annotation]==1 and types[read(annotation+1)[0]]=='Landroid/webkit/JavascriptInterface;'
    bridge.append(methods[w(k)][1])
assert sorted(bridge)==['copyText','pasteText','readShare','saveFile','sharedText','videoLocation']
cd=w(c+24)
assert b[cd:cd+4]==bytes([0,0,1,7])
i=cd+4
for total in [1,7]:
    idx=0
    for _ in range(total):
        delta,i=read(i);flags,i=read(i);offset,i=read(i)
        idx+=delta
        owner,name,(ret,args)=methods[idx]
        regs=h(offset);assert h(offset+2)==len(args)+1
        assert owner==types[w(c)] and offset%4==0
        count=w(offset+12);raw=st.unpack_from('<'+'H'*count,b,offset+16)
        pc=0;points=set();targets=[]
        while pc<count:
            points.add(pc)
            code=raw[pc];op=code&255
            if op in [0x6e,0x6f,0x70,0x71]:
                dst=methods[raw[pc+1]]
                argc=code>>12
                assert argc==len(dst[2][1])+int(op!=0x71)
                assert all(((raw[pc+2]>>(j*4))&15)<regs for j in range(argc))
                if pc+3<count and raw[pc+3]&255 in (10,11,12):
                    assert raw[pc+3]&255==(12 if dst[2][0].startswith(('L','[')) else 11 if dst[2][0]=='J' else 10)
                pc+=3
            elif op in [10,11,12,14,17]:pc+=1
            elif op in [0x13,0x1a,0x1f,0x22,0x23]:pc+=2
            elif op==0x14:pc+=3
            elif 0x32<=op<=0x3d:
                targets.append(pc+st.unpack('<h',st.pack('<H',raw[pc+1]))[0]);pc+=2
            else:raise Exception(op)
        assert pc==count and set(targets)<=points
        if name=='saveFile':
            save_units=raw
            save_registers=regs
        print(name,count,'instruction units OK')

# Trace the compiled filename dispatch, rather than checking source strings.
def destination(filename):
    regs={save_registers-1:filename}
    raw=save_units
    start=next(pc+3 for pc in range(len(raw)-2) if raw[pc]&255==0x6e and
               raw[pc+1]<len(methods) and methods[raw[pc+1]][1]=='addRequestHeader'
               and raw[pc+3]&255==0x1a and strings[raw[pc+4]]=='Pictures')
    pc=start
    mime=None
    for _ in range(55):
        op=raw[pc]&255
        if op==0x1a:
            regs[raw[pc]>>8]=strings[raw[pc+1]]
            pc+=2
        elif op==0x6e:
            fn=methods[raw[pc+1]][1]
            args=[(raw[pc+2]>>(4*j))&15 for j in range(raw[pc]>>12)]
            if fn=='endsWith':
                value=regs[args[0]].endswith(regs[args[1]])
            elif fn=='setMimeType':
                mime=regs[args[1]]
            elif fn=='setDestinationInExternalPublicDir':
                return regs[args[1]],regs[args[2]],mime
            else:raise AssertionError(fn)
            pc+=3
        elif op==0x0a:
            regs[raw[pc]>>8]=value
            pc+=1
        elif op==0x38:
            pc+=2 if regs[raw[pc]>>8] else raw[pc+1]
        else:raise AssertionError(op)
    raise AssertionError('Missing public media destination')

assert 'Download' not in strings
for ext,mime in [('mp4','video/mp4'),('jpg','image/jpeg'),('jpeg','image/jpeg'),
                 ('png','image/png'),('webp','image/webp'),('gif','image/gif'),('avif','image/avif')]:
    name='shiying-1234567890123456789-1234567890000-01.'+ext
    directory='Movies' if ext=='mp4' else 'Pictures'
    assert destination(name)==(directory,name,mime)
    print(ext,directory,mime,'OK')
