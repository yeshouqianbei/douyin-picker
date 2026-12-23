"""Small offline DEX writer for the Shiying activity. No Android SDK dependency."""
import struct as st, hashlib, zlib
def h(*v):return st.pack('<'+'H'*len(v),*v)
def w(*v):return st.pack('<'+'I'*len(v),*v)
def u(n):
    assert n>=0
    return bytes([n]) if n<128 else bytes([n%128+128])+u(n>>7)
A='Lcn/shiying/picker/MainActivity;'
ACT='Landroid/app/Activity;'
ANN='Landroid/webkit/JavascriptInterface;'
S='Ljava/lang/String;'
INTENT='Landroid/content/Intent;'
OBJ='Ljava/lang/Object;'
CTX='Landroid/content/Context;'
CHAR='Ljava/lang/CharSequence;'
BUNDLE='Landroid/os/Bundle;'
WEB='Landroid/webkit/WebView;'
SET='Landroid/webkit/WebSettings;'
VIEW='Landroid/view/View;'
URL='Ljava/net/URL;'
HTTP='Ljava/net/HttpURLConnection;'
CON='Ljava/net/URLConnection;'
INPUT='Ljava/io/InputStream;'
OUT='Ljava/io/ByteArrayOutputStream;'
CLIP='Landroid/content/ClipboardManager;'
DATA='Landroid/content/ClipData;'
IT='Landroid/content/ClipData$Item;'
DM='Landroid/app/DownloadManager;'
REQ='Landroid/app/DownloadManager$Request;'
URI='Landroid/net/Uri;'
AGENT='Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
methods=set(); constants=set(); types={A,ACT,ANN}
defined={}
def reg(owner,name,ret,*args):
    i=(owner,name,(ret,args))
    methods.add(i)
    types.update([owner,ret,*args])
    return i
def method(name,ret='V',args=(),js=True,regs=12):
    global code
    key=reg(A,name,ret,*args)
    code=[]
    defined[key]=(regs,js,code)
    return regs-len(args)-1
def emit(*units):code.extend(units)
def call(cls,name,ret,params,registers,out=None,kind='v'):
    key=reg(cls,name,ret,*params)
    n=len(registers)
    assert n<=5 and n==len(params)+(kind!='s')
    enc=sum(r<<(4*j) for j,r in enumerate(registers))
    emit(dict(v=0x6e,d=0x70,s=0x71,b=0x6f)[kind]|(n<<12)|((enc>>16)<<8),('method',key),enc&65535)
    if out is not None:emit((0xc if ret.startswith(('L','[')) else 0xb if ret=='J' else 0xa)|(out<<8))
def new(i,cls,args=(),rs=()):
    types.add(cls)
    emit(0x22|i<<8,('type',cls));call(cls,'<init>','V',args,[i,*rs],kind='d')
def literal(r,s):
    constants.add(s)
    emit(0x1a|r<<8,('string',s))
def const(r,n):emit(0x13|r<<8,n&65535)
def cast(r,t):
    types.add(t);emit(0x1f|r<<8,('type',t))
def mark(label):emit(('label',label))
def jump(op,a,label,b=0):emit(op|a<<8|b<<12,('jump',label))
def ret(r):emit(0x11|r<<8)
def check(v,pattern):
    literal(8,pattern);call(S,'matches','Z',[S],[v,8],9);jump(0x38,9,'fail')
def failure():
    mark('fail');literal(0,'');ret(0)
def service(name,cls,activity):
    literal(1,name);call(CTX,'getSystemService',OBJ,[S],[activity,1],0);cast(0,cls)
def header(key,val):
    literal(1,key);literal(2,val);call(CON,'setRequestProperty','V',[S,S],[0,1,2])

p=method('<init>',js=False)
call(ACT,'<init>','V',[],[p],kind='d');emit(14)
p=method('onCreate',args=(BUNDLE,),js=False)
call(ACT,'onCreate','V',[BUNDLE],[p,p+1],kind='b')
const(1,1);call(ACT,'requestWindowFeature','Z',['I'],[p,1])
new(0,WEB,[CTX],[p])
call(WEB,'getSettings',SET,[],[0],2)
for fn in ['setJavaScriptEnabled','setDomStorageEnabled']:
    call(SET,fn,'V',['Z'],[2,1])
const(1,0)
for fn in ['setAllowFileAccess','setAllowContentAccess','setAllowUniversalAccessFromFileURLs','setAllowFileAccessFromFileURLs']:
    call(SET,fn,'V',['Z'],[2,1])
literal(1,'Phone')
call(WEB,'addJavascriptInterface','V',[OBJ,S],[0,p,1])
call(ACT,'setContentView','V',[VIEW],[p,0])
literal(1,'file:///android_asset/index.html')
call(WEB,'loadUrl','V',[S],[0,1]);emit(14)

p=method('sharedText',S)
call(ACT,'getIntent',INTENT,[],[p],0)
literal(1,'android.intent.extra.TEXT');call(INTENT,'getStringExtra',S,[S],[0,1],2);ret(2)

p=method('pasteText',S)
service('clipboard',CLIP,p)
call(CLIP,'getPrimaryClip',DATA,[],[0],1);jump(0x38,1,'fail')
call(DATA,'getItemCount','I',[],[1],2);jump(0x38,2,'fail')
const(2,0);call(DATA,'getItemAt',IT,['I'],[1,2],3)
call(IT,'getText',CHAR,[],[3],4);jump(0x38,4,'fail')
call(OBJ,'toString',S,[],[4],5);ret(5);failure()

p=method('copyText','V',(S,))
service('clipboard',CLIP,p)
literal(1,'Shiying');call(DATA,'newPlainText',DATA,[CHAR,CHAR],[1,p+1],2,'s')
call(CLIP,'setPrimaryClip','V',[DATA],[0,2]);emit(14)

p=method('readShare',S,(S,))
check(p+1,r'https://(?:(?:www\.)?iesdouyin\.com/share/(?:video|note)/[0-9]{15,21}/|v\.douyin\.com/[a-zA-Z0-9_-]{3,80}/?)')
new(1,URL,[S],[p+1]);call(URL,'openConnection',CON,[],[1],0)
cast(0,HTTP)
const(1,0);call(HTTP,'setInstanceFollowRedirects','V',['Z'],[0,1])
const(1,12000)
for fn in ['setConnectTimeout','setReadTimeout']:call(CON,fn,'V',['I'],[0,1])
header('User-Agent',AGENT);header('Accept-Language','zh-CN,zh;q=0.9');header('Accept-Encoding','identity')
call(HTTP,'getResponseCode','I',[],[0],1)
const(2,200);jump(0x32,1,'html',2)
literal(2,'Location');call(CON,'getHeaderField',S,[S],[0,2],3)
call(HTTP,'disconnect','V',[],[0]);ret(3)
mark('html')
call(CON,'getInputStream',INPUT,[],[0],1)
new(2,OUT)
const(3,8192)
types.add('[B')
emit(0x23|4<<8|3<<12,('type','[B'))
const(5,0);emit(0x14|6<<8,0,80)
mark('read')
call(INPUT,'read','I',['[B'],[1,4],7)
jump(0x3d,7,'done')
call(OUT,'write','V',['[B','I','I'],[2,4,5,7])
call(OUT,'size','I',[],[2],7)
jump(0x34,7,'read',6)
mark('done')
call(INPUT,'close','V',[],[1]);call(HTTP,'disconnect','V',[],[0])
literal(4,'UTF-8');call(OUT,'toString',S,[S],[2,4],3);ret(3);failure()

# Inspect only a public player redirect. Never follow it in the bridge or
# stream a video into the WebView as text. JavaScript validates the CDN.
p=method('videoLocation',S,(S,))
check(p+1,r'https://aweme\.snssdk\.com/aweme/v1/play/\?video_id=[a-zA-Z0-9_-]{3,128}(?:&ratio=[0-9]{3,4}p)?(?:&line=[0-9]{1,2})?')
new(1,URL,[S],[p+1]);call(URL,'openConnection',CON,[],[1],0)
cast(0,HTTP)
const(1,0);call(HTTP,'setInstanceFollowRedirects','V',['Z'],[0,1])
const(1,8000)
for fn in ['setConnectTimeout','setReadTimeout']:call(CON,fn,'V',['I'],[0,1])
header('User-Agent',AGENT);header('Referer','https://www.iesdouyin.com/')
call(HTTP,'getResponseCode','I',[],[0],1)
literal(2,'Location');call(CON,'getHeaderField',S,[S],[0,2],3)
call(HTTP,'disconnect','V',[],[0])
const(2,300);jump(0x34,1,'fail',2)
const(2,400);jump(0x35,1,'fail',2)
ret(3);failure()

p=method('saveFile',S,(S,S),regs=13)
check(p+1,r'https://(?:aweme\.snssdk\.com|[A-Za-z0-9.-]+\.(?:douyinpic|douyinvod|douyinstatic|byteimg|bytedance|zjcdn|ibytedtos|douyin)\.com)/[^\s\\]+')
check(p+2,r'shiying-[0-9-]{15,60}\.(?:mp4|png|webp|jpg|jpeg|gif|avif)')
service('download',DM,p)
call(URI,'parse',URI,[S],[p+1],1,'s')
new(2,REQ,[URI],[1])
for name,val in [('User-Agent',AGENT),('Referer','https://www.iesdouyin.com/')]:
    literal(3,name);literal(4,val);call(REQ,'addRequestHeader',REQ,[S,S],[2,3,4])
# The app targets Android 10+. DownloadManager scans completed downloads in
# shared media directories. Classify only validated filenames, never a path
# provided by a shared link. The two JPEG suffixes share the default MIME.
literal(3,'Pictures')
literal(4,'image/jpeg')
for suffix,mime in [('mp4','video/mp4'), ('png','image/png'), ('webp','image/webp'),
                    ('gif','image/gif'), ('avif','image/avif')]:
    literal(5,'.'+suffix)
    call(S,'endsWith','Z',[S],[p+2,5],6)
    jump(0x38,6,'skip_'+suffix)
    if suffix=='mp4':literal(3,'Movies')
    literal(4,mime)
    mark('skip_'+suffix)
call(REQ,'setMimeType',REQ,[S],[2,4])
call(REQ,'setDestinationInExternalPublicDir',REQ,[S,S],[2,3,p+2])
call(REQ,'setTitle',REQ,[CHAR],[2,p+2])
const(4,1)
call(REQ,'setNotificationVisibility',REQ,['I'],[2,4])
call(DM,'enqueue','J',[REQ],[0,2],5)
literal(3,'ok');ret(3);failure()

def short(p):
    return ''.join('L' if c[0] in 'L[' else c for c in (p[0],*p[1]))
protos=sorted({m[2] for m in methods},key=lambda p:(p[0],p[1]))
strings=sorted(types|constants|{m[1] for m in methods}|{short(p) for p in protos})
types=sorted(types)
methods=sorted(methods)
s,t,m,q=strings.index,types.index,methods.index,protos.index
b=bytearray(112)
sections=[(0,1,0)]
def align():b.extend(bytes(-len(b)%4))
def section(kind,n,aligned=True):
    if aligned:align()
    sections.append((kind,n,len(b)))
    return len(b)
def patch(at,raw):b[at:at+len(raw)]=raw
so=section(1,len(strings));b+=bytes(len(strings)*4)
to=section(2,len(types))
for c in types:b+=w(s(c))
po=section(3,len(protos));b+=bytes(12*len(protos))
mo=section(5,len(methods))
for cls,name,proto in methods:b+=h(t(cls),q(proto))+w(s(name))
co=section(6,1);b+=bytes(32)
start=section(0x2002,len(strings))
for idx,txt in enumerate(strings):
    patch(so+4*idx,w(len(b)));b+=u(len(txt))+txt.encode('ascii')+bytes(1)
arglists=sorted({p[1] for p in protos if p[1]})
section(0x1001,len(arglists));argsAt={():0}
for arglist in arglists:
    align();argsAt[arglist]=len(b);b+=w(len(arglist))+h(*map(t,arglist))
for idx,p in enumerate(protos):patch(po+idx*12,w(s(short(p)),t(p[0]),argsAt[p[1]]))
ann=section(0x2004,1,False);b+=bytes([1])+u(t(ANN))+u(0)
aset=section(0x1003,1);b+=w(1,ann)
exposed=sorted(m(k) for k,v in defined.items() if v[1])
adir=section(0x2006,1);b+=w(0,0,len(exposed),0)
for idx in exposed:b+=w(idx,aset)
section(0x2001,len(defined));codeAt={}
for key,(regs,js,raw) in sorted(defined.items()):
    align();codeAt[key]=len(b)
    units=[];labels={}
    for op in raw:
        if isinstance(op,tuple) and op[0]=='label':labels[op[1]]=len(units)
        else:units.append(op)
    for i,op in enumerate(units):
        if isinstance(op,tuple):
            kind,x=op
            if kind=='jump':units[i]=(labels[x]-i+1)&65535
            else:units[i]={'string':s,'type':t,'method':m}[kind](x)
    b+=h(regs,len(key[2][1])+1,5,0)+w(0,len(units))+h(*units)
cd=section(0x2000,1,False);b+=u(0)+u(0)+u(1)+u(len(defined)-1)
for direct in [True,False]:
    prev=0
    for key in sorted(defined):
        if (key[1]=='<init>')!=direct:continue
        idx=m(key)
        b+=u(idx-prev)+u(0x10001 if direct else 1)+u(codeAt[key]);prev=idx
patch(co,w(t(A),0x11,t(ACT),0,0xffffffff,adir,cd,0))
mp=section(0x1000,1);b+=w(len(sections))
for typ,num,pos in sections:b+=h(typ,0)+w(num,pos)
patch(0,b'dex\n035\0')
patch(32,w(len(b),112,0x12345678,0,0,mp,len(strings),so,len(types),to,len(protos),po,0,0,len(methods),mo,1,co,len(b)-start,start))
patch(12,hashlib.sha1(b[32:]).digest());patch(8,w(zlib.adler32(b[12:])))
open('classes.dex','wb').write(b)
print('DEX:',len(b),'bytes',len(methods),'methods',len(strings),'strings')
