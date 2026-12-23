from zipfile import ZipFile,ZIP_DEFLATED
import struct
with ZipFile('unaligned.apk','a') as archive:archive.write('classes.dex','classes.dex',compress_type=ZIP_DEFLATED)
with ZipFile('unaligned.apk') as apk, open('unaligned.apk','rb') as data:
    assert not apk.testzip()
    for member in apk.infolist():
        if member.compress_type!=0:continue
        data.seek(member.header_offset+26)
        nm,extra=struct.unpack('<HH',data.read(4))
        start=data.tell()+nm+extra
        assert start%4==0
        print(member.filename,'aligned at',start)
